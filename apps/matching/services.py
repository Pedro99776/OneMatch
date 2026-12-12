import logging
import threading

from django.db import transaction
from django.db.models import OuterRef, Q, Subquery, prefetch_related_objects
from django.utils import timezone

from apps.accounts.models import Profile
from apps.chat.models import Conversation
from .models import Like, Match

logger = logging.getLogger(__name__)

FREE_DAILY_LIKES = 10

# Erro genérico: nunca revela por que o perfil não está disponível
TARGET_UNAVAILABLE = {
    "success": False,
    "message": "Ops! Esse perfil não está mais disponível.",
    "code": "target_unavailable",
    "is_match": False,
}


def _genders_compatible(a: Profile, b: Profile) -> bool:
    """Cada um precisa buscar o gênero do outro (ou 'Todos')."""
    def accepts(seeker, other):
        if not seeker.looking_for or seeker.looking_for == 'A':
            return True
        return seeker.looking_for == other.gender
    return accepts(a, b) and accepts(b, a)


def is_eligible_target(from_profile: Profile, to_profile: Profile) -> bool:
    """
    O alvo de um like precisa poder aparecer no feed de quem curte:
    conta ativa, perfil completo, gêneros compatíveis, sem bloqueio entre os
    dois e sem pausa. Idade e distância não entram aqui porque o feed pode
    relaxar esses filtros quando fica vazio.
    """
    if not to_profile.user.is_active or not to_profile.display_name:
        return False
    if getattr(to_profile, 'is_paused', False):
        return False
    if not _genders_compatible(from_profile, to_profile):
        return False
    from apps.safety.services import is_blocked_between
    return not is_blocked_between(from_profile.user_id, to_profile.user_id)


def _today_start():
    """Meia-noite no fuso do app (America/Sao_Paulo), não em UTC."""
    return timezone.localtime().replace(hour=0, minute=0, second=0, microsecond=0)


def _push_match_created(match_id, pairs):
    """Push dos dois lados, em segundo plano: o Firebase não segura a resposta do like."""
    from django.db import connection
    try:
        from apps.notifications.services import send_push_to_user
        push_data = {'type': 'match_created', 'match_id': str(match_id)}
        for user, other_name in pairs:
            send_push_to_user(
                user, 'Novo Match! 💜',
                f'Você e {other_name or "alguém"} deram match! Comece a conversar agora.',
                data=push_data,
            )
    except Exception as e:
        logger.warning(f"Falha ao enviar push de match: {e}")
    finally:
        connection.close()  # a thread tem a própria conexão


def _notify_match_created(match, from_user, to_user, from_name='', to_name=''):
    """
    Roda só depois do commit. Quem curtiu já fica sabendo pela resposta do
    like; o WebSocket vai só para a outra pessoa (cada aviso é uma ida e volta
    até o Redis). O push vai numa thread para não atrasar a resposta.
    """
    try:
        from asgiref.sync import async_to_sync
        from channels.layers import get_channel_layer
        channel_layer = get_channel_layer()
        if channel_layer:
            async_to_sync(channel_layer.group_send)(f'user_notifications_{to_user.id}', {
                'type': 'notification_message',
                'message': {'type': 'match_created', 'match_id': match.id},
            })
    except Exception as e:
        logger.warning(f"Falha ao notificar match via WebSocket: {e}")

    threading.Thread(
        target=_push_match_created,
        args=(match.id, ((from_user, to_name), (to_user, from_name))),
        daemon=True,
    ).start()


class MatchService:
    """Lógica core de negócio do Match Único e Limites (Monetização)"""

    @staticmethod
    def can_user_like(user, profile=None) -> dict:
        """Verifica se o usuário pode dar like baseado no status do match e limites diários"""
        profile = profile or user.profile
        if profile.has_active_match:
            return {
                "allowed": False,
                "reason": "Você já tem um match ativo. Desfaça-o primeiro para curtir novos perfis.",
                "code": "has_active_match",
            }

        if not user.is_premium:
            likes_today = Like.objects.filter(from_user=user, created_at__gte=_today_start()).count()
            if likes_today >= FREE_DAILY_LIKES:
                return {
                    "allowed": False,
                    "reason": f"Você atingiu o limite de {FREE_DAILY_LIKES} likes por dia. Volte amanhã!",
                    "code": "daily_limit",
                }

        return {"allowed": True, "reason": "", "code": None}

    @staticmethod
    def process_like(from_user, to_user, is_super_like=False, comment='', comment_target='') -> dict:
        """
        Processa um like e verifica se gerou match.

        Integridade:
        1. Trava os DOIS perfis com select_for_update, sempre em ordem crescente
           de user_id. Sem isso, "A curte B" e "C curte A" ao mesmo tempo
           travavam perfis diferentes e A podia ficar com dois matches.
           A ordem fixa evita deadlock entre likes cruzados.
        2. Relê has_active_match das linhas travadas (não do cache do request).
        3. Erro genérico quando o alvo está indisponível.
        4. WebSocket e push só depois do commit: a trava não espera o Firebase.
        """
        with transaction.atomic():
            locked = {
                p.user_id: p
                for p in Profile.objects.select_for_update()
                .select_related('user')
                .filter(user_id__in=[from_user.id, to_user.id])
                .order_by('user_id')
            }
            from_profile = locked.get(from_user.id)
            to_profile = locked.get(to_user.id)
            if from_profile is None or to_profile is None:
                return dict(TARGET_UNAVAILABLE, message="Não foi possível completar a ação. Tente novamente.",
                            code="generic_error")

            can_like = MatchService.can_user_like(from_user, from_profile)
            if not can_like['allowed']:
                return {
                    "success": False,
                    "message": can_like['reason'],
                    "code": can_like['code'],
                    "is_match": False,
                }

            # Prazo do match vencido não pode impedir o like (só olha quem tem match)
            if from_profile.has_active_match or to_profile.has_active_match:
                for profile in (from_profile, to_profile):
                    if profile.has_active_match:
                        current = MatchService.get_active_match(profile.user)
                        if current and expire_match_if_due(current):
                            profile.refresh_from_db(fields=['has_active_match'])
                can_like = MatchService.can_user_like(from_user, from_profile)
                if not can_like['allowed']:
                    return {
                        "success": False,
                        "message": can_like['reason'],
                        "code": can_like['code'],
                        "is_match": False,
                    }

            if to_profile.has_active_match or not is_eligible_target(from_profile, to_profile):
                return dict(TARGET_UNAVAILABLE)

            like_type = 'super' if is_super_like else 'normal'
            like_defaults = {
                'like_type': like_type,
                'comment': (comment or '').strip()[:300],
                'comment_target': (comment_target or '')[:40],
                'created_at': timezone.now(),
            }

            # As duas direções numa consulta só (cada consulta atravessa o continente)
            pair = {
                lk.from_user_id: lk
                for lk in Like.objects.filter(
                    Q(from_user=to_user, to_user=from_user) | Q(from_user=from_user, to_user=to_user)
                )
            }
            mutual_like = pair.get(to_user.id)
            if mutual_like and not mutual_like.is_active:
                mutual_like = None

            def save_my_like(active):
                mine = pair.get(from_user.id)
                if mine is None:
                    return Like.objects.create(from_user=from_user, to_user=to_user, is_active=active, **like_defaults)
                for field, value in {**like_defaults, 'is_active': active}.items():
                    setattr(mine, field, value)
                mine.save(update_fields=[*like_defaults, 'is_active'])
                return mine

            if not mutual_like:
                save_my_like(active=True)
                return {"success": True, "message": "Like enviado com sucesso.", "is_match": False}

            # É UM MATCH!
            match = Match.objects.create(user_1=from_user, user_2=to_user)
            Profile.objects.filter(user_id__in=[from_user.id, to_user.id]).update(has_active_match=True)

            mutual_like.is_active = False
            mutual_like.save(update_fields=['is_active'])
            my_like = save_my_like(active=False)

            conversation = Conversation.objects.create(match=match)
            _open_conversation_with_like_comments(conversation, [mutual_like, my_like])

            names = (from_profile.display_name, to_profile.display_name)
            transaction.on_commit(lambda: _notify_match_created(match, from_user, to_user, *names))

        return {
            "success": True,
            "message": "É um Match!",
            "is_match": True,
            "match_id": match.id,
        }

    @staticmethod
    def get_active_match(user):
        return Match.objects.filter(
            (Q(user_1=user) | Q(user_2=user)) & Q(status='active')
        ).first()

    @staticmethod
    def unmatch(user, match_id, reason='', farewell='', status='unmatched') -> bool:
        """Desfaz o match e libera os dois usuários."""
        from apps.chat.models import Message

        with transaction.atomic():
            try:
                match = Match.objects.select_for_update().get(id=match_id, status='active')
            except Match.DoesNotExist:
                return False

            if user is not None and user.id not in (match.user_1_id, match.user_2_id):
                return False

            farewell = (farewell or '').strip()[:300]
            if farewell and user is not None:
                conversation = getattr(match, 'conversation', None)
                if conversation:
                    Message.objects.create(
                        conversation=conversation, sender=user,
                        content=farewell, kind=Message.KIND_FAREWELL,
                    )

            match.status = status
            match.unmatched_at = timezone.now()
            match.unmatched_by = user
            match.unmatch_reason = (reason or '')[:30]
            match.save()

            Profile.objects.filter(user_id__in=[match.user_1_id, match.user_2_id]).update(has_active_match=False)

            # A conversa fica no histórico, mas não aceita novas mensagens
            transaction.on_commit(lambda: notify_match_ended(match, user))
        return True


def expire_match_if_due(match) -> bool:
    """
    Expira o match se ninguém mandou mensagem (de texto) dentro do prazo.
    Verificado sob demanda (quando qualquer um dos dois abre o app) e também
    pelo comando `python manage.py expire_matches` (para um cron).
    """
    from apps.chat.models import Message
    from .rules import FIRST_MESSAGE_WINDOW

    if match.status != 'active' or timezone.now() < match.created_at + FIRST_MESSAGE_WINDOW:
        return False
    if Message.objects.filter(conversation__match=match, kind=Message.KIND_TEXT).exists():
        return False
    return MatchService.unmatch(None, match.id, reason='first_message_timeout', status='expired')


def load_current_match(user):
    """
    Match ativo com tudo o que o app mostra, em poucas consultas:
    - a data da última mensagem de texto vem junto, numa subconsulta;
    - fotos e perguntas dos dois perfis vêm numa consulta cada;
    - as respostas da pergunta a dois vêm em subconsultas.
    Já expira o match se o prazo da primeira mensagem passou (retorna None).
    """
    from apps.chat.models import Message, PairAnswer
    from .rules import FIRST_MESSAGE_WINDOW

    last_text = (
        Message.objects.filter(conversation__match=OuterRef('pk'), kind=Message.KIND_TEXT)
        .order_by('-created_at').values('created_at')[:1]
    )
    match = (
        Match.objects.filter((Q(user_1=user) | Q(user_2=user)) & Q(status='active'))
        .select_related('user_1__profile', 'user_2__profile')
        .annotate(
            last_text_at=Subquery(last_text),
            # Respostas da pergunta a dois, sem pedido extra ao banco
            pair_answer_1=Subquery(
                PairAnswer.objects.filter(match=OuterRef('pk'), user=OuterRef('user_1')).values('text')[:1]
            ),
            pair_answer_2=Subquery(
                PairAnswer.objects.filter(match=OuterRef('pk'), user=OuterRef('user_2')).values('text')[:1]
            ),
        )
        .first()
    )
    if not match:
        return None
    if match.last_text_at is None and timezone.now() >= match.created_at + FIRST_MESSAGE_WINDOW:
        MatchService.unmatch(None, match.id, reason='first_message_timeout', status='expired')
        return None

    match._last_text_at = match.last_text_at  # usado pelo MatchSerializer
    profiles = [p for p in (getattr(match.user_1, 'profile', None), getattr(match.user_2, 'profile', None)) if p]
    prefetch_related_objects(profiles, 'photos', 'prompts')
    return match


def expire_due_match_for(user) -> bool:
    match = MatchService.get_active_match(user)
    return bool(match and expire_match_if_due(match))


def _open_conversation_with_like_comments(conversation, likes):
    """Comentários feitos ao curtir viram as primeiras mensagens do chat."""
    from apps.chat.models import Message
    for like in sorted(likes, key=lambda lk: lk.created_at):
        if like.comment:
            Message.objects.create(
                conversation=conversation,
                sender_id=like.from_user_id,
                content=like.comment,
                kind=Message.KIND_LIKE_COMMENT,
                context=like.comment_target,
            )


def notify_match_ended(match, ended_by):
    """Avisa os dois (WebSocket do chat, do app e push para quem não encerrou)."""
    try:
        from asgiref.sync import async_to_sync
        from channels.layers import get_channel_layer
        channel_layer = get_channel_layer()
        if channel_layer:
            event = {
                'type': 'match_ended',
                'match_id': match.id,
                'status': match.status,
                'ended_by': ended_by.id if ended_by else None,
            }
            async_to_sync(channel_layer.group_send)(f'chat_{match.id}', event)
            for uid in (match.user_1_id, match.user_2_id):
                async_to_sync(channel_layer.group_send)(
                    f'user_notifications_{uid}',
                    {'type': 'notification_message', 'message': {**event, 'type': 'match_ended'}},
                )
    except Exception as e:
        logger.warning(f"Falha ao avisar fim do match via WebSocket: {e}")

    try:
        from apps.notifications.services import send_push_to_user
        if match.status == 'expired':
            targets = [match.user_1, match.user_2]
            body = 'O prazo para a primeira mensagem acabou. Você já pode conhecer outras pessoas.'
        else:
            targets = [u for u in (match.user_1, match.user_2) if ended_by is None or u.id != ended_by.id]
            body = 'Seu match foi encerrado. Você já pode conhecer outras pessoas.'
        for target in targets:
            send_push_to_user(target, 'Match encerrado', body, data={'type': 'match_ended', 'match_id': str(match.id)})
    except Exception as e:
        logger.warning(f"Falha ao enviar push de fim de match: {e}")
