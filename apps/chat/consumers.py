import json
import logging
import time
from collections import deque

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncWebsocketConsumer
from django.contrib.auth import get_user_model

from apps.accounts.authentication import touch_last_active
from apps.matching.models import Match
from . import presence
from .models import ALLOWED_REACTIONS, MAX_MESSAGE_LENGTH, Conversation, Message, MessageReaction

User = get_user_model()
logger = logging.getLogger(__name__)

# Limites por conexão
MAX_MESSAGES_PER_WINDOW = 15
MESSAGE_WINDOW_SECONDS = 10
MIN_TYPING_INTERVAL = 1.0  # evento "digitando" no máximo 1x por segundo

CLOSE_NOT_ALLOWED = 4403


class ChatConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        self.user = self.scope['user']
        self.match_id = None
        self.is_present = False

        if self.user.is_anonymous:
            await self.close(code=CLOSE_NOT_ALLOWED)
            return

        try:
            match_id = int(self.scope['url_route']['kwargs']['match_id'])
        except (TypeError, ValueError):
            await self.close(code=CLOSE_NOT_ALLOWED)
            return

        match = await self.get_active_match(match_id)
        if match is None:
            await self.close(code=CLOSE_NOT_ALLOWED)
            return

        self.match_id = match.id
        self.other_user_id = match.other_user_id(self.user.id)
        self.room_group_name = f'chat_{self.match_id}'
        self.sent_times = deque()
        self.last_typing = 0.0

        await self.channel_layer.group_add(self.room_group_name, self.channel_name)
        await self.accept()
        await database_sync_to_async(presence.mark_present)(self.match_id, self.user.id)
        await database_sync_to_async(touch_last_active)(self.user.id)
        self.is_present = True

        # Quem entra fica sabendo se a outra pessoa já está na conversa, e ela é avisada
        other_present = await database_sync_to_async(presence.is_present)(self.match_id, self.other_user_id)
        await self.send(text_data=json.dumps({
            'type': 'presence', 'user_id': self.other_user_id, 'present': other_present,
        }))
        await self.channel_layer.group_send(
            self.room_group_name, {'type': 'presence_status', 'user_id': self.user.id, 'present': True}
        )

    async def disconnect(self, close_code):
        if not self.match_id:
            return
        await self.channel_layer.group_discard(self.room_group_name, self.channel_name)
        if self.is_present:
            await database_sync_to_async(presence.mark_absent)(self.match_id, self.user.id)
            self.is_present = False
            # Só avisa a saída quando não sobrou outra conexão aberta (outro aparelho ou aba)
            still_here = await database_sync_to_async(presence.is_present)(self.match_id, self.user.id)
            if not still_here:
                await self.channel_layer.group_send(
                    self.room_group_name, {'type': 'presence_status', 'user_id': self.user.id, 'present': False}
                )

    # ------------------------------------------------------------------
    # Recebe do app
    # ------------------------------------------------------------------
    async def receive(self, text_data=None, bytes_data=None):
        try:
            data = json.loads(text_data or '')
            if not isinstance(data, dict):
                raise ValueError
        except ValueError:
            await self.send_error('invalid_payload', 'Mensagem em formato inválido.')
            return

        msg_type = data.get('type', 'chat_message')

        if msg_type == 'ping':
            await database_sync_to_async(presence.refresh_presence)(self.match_id, self.user.id)
            await database_sync_to_async(touch_last_active)(self.user.id)
            await self.send(text_data=json.dumps({'type': 'pong'}))
        elif msg_type == 'typing':
            await self.handle_typing(bool(data.get('is_typing', False)))
        elif msg_type == 'read_receipt':
            await self.mark_messages_read()
            await self.channel_layer.group_send(
                self.room_group_name, {'type': 'read_receipt_status', 'reader_id': self.user.id}
            )
        elif msg_type == 'reaction':
            await self.handle_reaction(data.get('message_id'), data.get('emoji'))
        elif msg_type == 'chat_message':
            await self.handle_chat_message(data.get('message'), data.get('client_id'))
        else:
            await self.send_error('unknown_type', 'Tipo de mensagem desconhecido.')

    async def handle_typing(self, is_typing):
        now = time.monotonic()
        if is_typing and now - self.last_typing < MIN_TYPING_INTERVAL:
            return
        self.last_typing = now if is_typing else 0.0
        await self.channel_layer.group_send(
            self.room_group_name,
            {'type': 'typing_status', 'sender_id': self.user.id, 'is_typing': is_typing},
        )

    async def handle_chat_message(self, message, client_id):
        if not isinstance(message, str) or not message.strip():
            return
        message = message.strip()
        client_id = str(client_id)[:64] if client_id else None

        if len(message) > MAX_MESSAGE_LENGTH:
            await self.send_error('too_long', f'A mensagem pode ter no máximo {MAX_MESSAGE_LENGTH} caracteres.', client_id)
            return

        now = time.monotonic()
        while self.sent_times and now - self.sent_times[0] > MESSAGE_WINDOW_SECONDS:
            self.sent_times.popleft()
        if len(self.sent_times) >= MAX_MESSAGES_PER_WINDOW:
            await self.send_error('rate_limited', 'Você está enviando mensagens rápido demais. Aguarde um instante.', client_id)
            return
        self.sent_times.append(now)

        msg_data = await self.save_message(message)
        if not msg_data:
            await self.send_error('match_inactive', 'Este match foi encerrado.', client_id)
            return

        await self.channel_layer.group_send(
            self.room_group_name,
            {'type': 'chat_message', **msg_data, 'message': message, 'client_id': client_id},
        )

        # Destinatário fora do chat: a mensagem segue pelo canal de avisos (o app
        # guarda e mostra na hora ao abrir a conversa) e por push.
        if not await database_sync_to_async(presence.is_present)(self.match_id, self.other_user_id):
            await self.notify_recipient(message, msg_data)
            await database_sync_to_async(self.send_push)(message, msg_data['sender_name'])

    async def notify_recipient(self, message, msg_data):
        try:
            await self.channel_layer.group_send(f'user_notifications_{self.other_user_id}', {
                'type': 'notification_message',
                'message': {
                    'type': 'new_message',
                    'match_id': int(self.match_id),
                    'message': {
                        'id': msg_data['msg_id'],
                        'content': message,
                        'created_at': msg_data['created_at'],
                        'sender_id': msg_data['sender_id'],
                        'sender_name': msg_data['sender_name'],
                        'is_read': False,
                        'kind': msg_data['kind'],
                        'context': '',
                        'reactions': {},
                    },
                },
            })
        except Exception as e:  # o aviso é um extra: a mensagem já está salva
            logger.warning(f'Falha ao avisar destinatário pelo canal de avisos: {e}')

    async def handle_reaction(self, message_id, emoji):
        if emoji not in ALLOWED_REACTIONS and emoji not in (None, ''):
            await self.send_error('invalid_reaction', 'Reação não permitida.')
            return
        result = await self.save_reaction(message_id, emoji or None)
        if result is None:
            return
        await self.channel_layer.group_send(
            self.room_group_name,
            {'type': 'reaction_status', 'message_id': result, 'user_id': self.user.id, 'emoji': emoji or None},
        )

    async def send_error(self, code, detail, client_id=None):
        await self.send(text_data=json.dumps({'type': 'error', 'code': code, 'detail': detail, 'client_id': client_id}))

    # ------------------------------------------------------------------
    # Eventos do grupo (Redis) -> app
    # ------------------------------------------------------------------
    async def chat_message(self, event):
        await self.send(text_data=json.dumps({
            'type': 'chat_message',
            'message': event['message'],
            'sender_id': event['sender_id'],
            'sender_name': event['sender_name'],
            'msg_id': event['msg_id'],
            'created_at': event.get('created_at', ''),
            'kind': event.get('kind', Message.KIND_TEXT),
            # Card do encontro e propostas que ele substituiu
            'date': event.get('date'),
            'replaced': event.get('replaced') or [],
            # Só quem enviou precisa do client_id para confirmar a mensagem otimista
            'client_id': event.get('client_id') if event['sender_id'] == self.user.id else None,
        }))

    async def typing_status(self, event):
        if event['sender_id'] == self.user.id:
            return
        await self.send(text_data=json.dumps({
            'type': 'typing', 'sender_id': event['sender_id'], 'is_typing': event['is_typing'],
        }))

    async def read_receipt_status(self, event):
        if event['reader_id'] == self.user.id:
            return
        await self.send(text_data=json.dumps({'type': 'read_receipt', 'reader_id': event['reader_id']}))

    async def presence_status(self, event):
        if event['user_id'] == self.user.id:
            return
        await self.send(text_data=json.dumps({
            'type': 'presence', 'user_id': event['user_id'], 'present': event['present'],
        }))

    async def reaction_status(self, event):
        await self.send(text_data=json.dumps({
            'type': 'reaction', 'message_id': event['message_id'],
            'user_id': event['user_id'], 'emoji': event['emoji'],
        }))

    async def date_status(self, event):
        await self.send(text_data=json.dumps({
            'type': 'date_status', 'message_id': event['message_id'], 'date': event['date'],
        }))

    async def pair_question_status(self, event):
        """Cada um recebe a própria visão: a resposta da outra pessoa só quando as duas existem."""
        from datetime import datetime
        from .pair_question import build_state

        answers = event['answers']
        state = build_state(
            event['question'], datetime.fromisoformat(event['deadline']),
            answers.get(str(self.user.id)), answers.get(str(self.other_user_id)),
        )
        await self.send(text_data=json.dumps({'type': 'pair_question', 'pair_question': state}))

    async def match_ended(self, event):
        """Match encerrado (unmatch, bloqueio ou prazo): avisa o app e fecha."""
        await self.send(text_data=json.dumps({
            'type': 'match_ended', 'match_id': event['match_id'],
            'status': event.get('status'), 'ended_by': event.get('ended_by'),
        }))
        await self.close(code=CLOSE_NOT_ALLOWED)

    # ------------------------------------------------------------------
    # Banco de dados
    # ------------------------------------------------------------------
    @database_sync_to_async
    def get_active_match(self, match_id):
        match = Match.objects.filter(id=match_id, status='active').first()
        if match and self.user.id in (match.user_1_id, match.user_2_id):
            return match
        return None

    @database_sync_to_async
    def save_message(self, content):
        conversation = (
            Conversation.objects.select_related('match')
            .filter(match_id=self.match_id, match__status='active')
            .first()
        )
        if not conversation:
            return None
        msg = Message.objects.create(conversation=conversation, sender=self.user, content=content)
        sender_name = self.user.profile.display_name if hasattr(self.user, 'profile') else self.user.username
        return {
            'msg_id': msg.id,
            'sender_id': self.user.id,
            'sender_name': sender_name,
            'created_at': msg.created_at.isoformat(),
            'kind': msg.kind,
        }

    @database_sync_to_async
    def mark_messages_read(self):
        Message.objects.filter(
            conversation__match_id=self.match_id, is_read=False
        ).exclude(sender=self.user).update(is_read=True)

    @database_sync_to_async
    def save_reaction(self, message_id, emoji):
        try:
            message = Message.objects.get(pk=int(message_id), conversation__match_id=self.match_id)
        except (Message.DoesNotExist, TypeError, ValueError):
            return None
        if emoji is None:
            MessageReaction.objects.filter(message=message, user=self.user).delete()
        else:
            MessageReaction.objects.update_or_create(message=message, user=self.user, defaults={'emoji': emoji})
        return message.id

    def send_push(self, message_text, sender_name):
        """Push para o destinatário (chamado só quando ele não está com o chat aberto)."""
        try:
            from apps.notifications.services import send_push_to_user
            recipient = User.objects.select_related('profile').get(pk=self.other_user_id)
            show_preview = getattr(getattr(recipient, 'profile', None), 'push_show_preview', True)
            if show_preview:
                body = message_text[:100] + ('...' if len(message_text) > 100 else '')
                title = sender_name
            else:
                body = 'Você recebeu uma nova mensagem.'
                title = 'OneMatch'
            send_push_to_user(
                recipient, title, body,
                data={'type': 'new_message', 'match_id': str(self.match_id)},
            )
        except Exception as e:
            logger.warning(f'Falha ao enviar push de mensagem: {e}')


class NotificationConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        self.user = self.scope['user']

        if self.user.is_anonymous:
            await self.close(code=CLOSE_NOT_ALLOWED)
            return

        self.room_group_name = f'user_notifications_{self.user.id}'
        await self.channel_layer.group_add(self.room_group_name, self.channel_name)
        await self.accept()

    async def disconnect(self, close_code):
        if hasattr(self, 'room_group_name'):
            await self.channel_layer.group_discard(self.room_group_name, self.channel_name)

    async def receive(self, text_data=None, bytes_data=None):
        pass  # canal só de saída

    async def notification_message(self, event):
        await self.send(text_data=json.dumps(event['message']))
