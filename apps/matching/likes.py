"""
Curtidas recebidas e enviadas (aba Curtidas).

Recebidas: aparecem sempre os destaques e as curtidas com mensagem. As outras
ficam escondidas, e uma por dia (a mais antiga) é liberada de graça. Quem é
premium vê todas. De uma curtida escondida o servidor não manda nada que
identifique quem curtiu.
"""
from django.db.models import Q
from django.utils import timezone

from apps.accounts.models import ProfilePhoto, ProfilePrompt
from apps.accounts.serializers import PublicProfileSerializer
from apps.safety.services import hidden_user_ids

from .models import Like, LikeReveal, Pass


def _is_special(like):
    return like.like_type == 'super' or bool(like.comment)


def _targets(user, likes):
    """O que foi curtido em cada curtida com mensagem: a resposta ou a foto do usuário."""
    prompt_ids, photo_ids = set(), set()
    for like in likes:
        kind, _, raw = (like.comment_target or '').partition(':')
        if raw.isdigit():
            if kind == 'prompt':
                prompt_ids.add(int(raw))
            elif kind == 'photo':
                photo_ids.add(int(raw))
    prompts = {p.id: p for p in ProfilePrompt.objects.filter(id__in=prompt_ids, profile__user=user)} if prompt_ids else {}
    photos = {p.id: p for p in ProfilePhoto.objects.filter(id__in=photo_ids, profile__user=user)} if photo_ids else {}
    return prompts, photos


def _target_payload(like, prompts, photos, request):
    kind, _, raw = (like.comment_target or '').partition(':')
    if not raw.isdigit():
        return None
    if kind == 'prompt' and int(raw) in prompts:
        p = prompts[int(raw)]
        return {'type': 'prompt', 'question': p.question, 'answer': p.answer}
    if kind == 'photo' and int(raw) in photos:
        url = photos[int(raw)].image.url
        return {'type': 'photo', 'image': request.build_absolute_uri(url) if request else url}
    return None


def received_likes(user, request=None):
    """Curtidas recebidas ainda pendentes, da mais nova para a mais antiga."""
    hidden = hidden_user_ids(user)
    likes = list(
        Like.objects.filter(
            to_user=user, is_active=True,
            from_user__is_active=True,
            from_user__profile__is_paused=False,
            from_user__profile__has_active_match=False,
        )
        .exclude(from_user_id__in=hidden)
        .select_related('from_user__profile', 'from_user')
        .prefetch_related('from_user__profile__photos', 'from_user__profile__prompts')
        .order_by('created_at')
    )
    # Quem eu já passei depois de receber a curtida sai da lista
    passed = dict(
        Pass.objects.filter(from_user=user, to_user_id__in=[lk.from_user_id for lk in likes])
        .values_list('to_user_id', 'created_at')
    )
    likes = [lk for lk in likes if not (lk.from_user_id in passed and passed[lk.from_user_id] >= lk.created_at)]

    # Liberadas antes e a de hoje, numa consulta só
    today = timezone.localdate()
    rows = list(
        LikeReveal.objects.filter(user=user)
        .filter(Q(like__in=[lk.id for lk in likes]) | Q(revealed_on=today))
        .values_list('like_id', 'revealed_on')
    )
    revealed = {like_id for like_id, _ in rows}
    # A curtida grátis do dia: a mais antiga entre as escondidas
    free_today_used = any(day == today for _, day in rows)
    if not user.is_premium and not free_today_used:
        oldest_locked = next((lk for lk in likes if not _is_special(lk) and lk.id not in revealed), None)
        if oldest_locked:
            LikeReveal.objects.get_or_create(like=oldest_locked, defaults={'user': user, 'revealed_on': today})
            revealed.add(oldest_locked.id)
            free_today_used = True

    prompts, photos = _targets(user, [lk for lk in likes if lk.comment])
    items = []
    for like in reversed(likes):
        visible = user.is_premium or _is_special(like) or like.id in revealed
        if not visible:
            items.append({'id': like.id, 'visible': False, 'created_at': like.created_at})
            continue
        items.append({
            'id': like.id,
            'visible': True,
            'created_at': like.created_at,
            'is_super': like.like_type == 'super',
            'comment': like.comment,
            'target': _target_payload(like, prompts, photos, request) if like.comment else None,
            'free_reveal': like.id in revealed and not _is_special(like),
            'profile': PublicProfileSerializer(like.from_user.profile, context={'request': request}).data,
        })

    locked = sum(1 for item in items if not item['visible'])
    return {
        'results': items,
        'locked_count': locked,
        # Ainda tem escondida e a grátis de hoje já foi usada: a próxima vem amanhã
        'next_free_tomorrow': bool(locked) and free_today_used,
        'is_premium': user.is_premium,
    }


def sent_likes(user, request=None):
    """Curtidas que enviei e ainda esperam resposta, da mais nova para a mais antiga."""
    hidden = hidden_user_ids(user)
    likes = (
        Like.objects.filter(from_user=user, is_active=True, to_user__is_active=True)
        .exclude(to_user_id__in=hidden)
        .select_related('to_user__profile', 'to_user')
        .prefetch_related('to_user__profile__photos', 'to_user__profile__prompts')
        .order_by('-created_at')
    )
    items = []
    for like in likes:
        profile = like.to_user.profile
        items.append({
            'id': like.id,
            'created_at': like.created_at,
            'is_super': like.like_type == 'super',
            'comment': like.comment,
            # Pausado ou em outro match: a curtida fica guardada, mas não dá match agora
            'available': not (profile.is_paused or profile.has_active_match),
            'profile': PublicProfileSerializer(profile, context={'request': request}).data,
        })
    return {'results': items}

