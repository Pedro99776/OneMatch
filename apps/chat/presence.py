"""
Presença no chat: quem está com a conversa aberta agora.

Guardado no cache 'shared' (Redis em produção), para que todas as instâncias
do Cloud Run enxerguem o mesmo estado. Cada conexão conta +1; o valor expira
sozinho em PRESENCE_TTL se a instância cair sem avisar, e o app renova com um
'ping' a cada ~45 s enquanto a tela está aberta.
"""
import logging

from django.core.cache import caches

logger = logging.getLogger(__name__)

PRESENCE_TTL = 120  # segundos


def _key(match_id, user_id):
    return f'chat_presence:{match_id}:{user_id}'


def _cache():
    return caches['shared']


def mark_present(match_id, user_id):
    cache, key = _cache(), _key(match_id, user_id)
    try:
        if not cache.add(key, 1, PRESENCE_TTL):
            cache.incr(key)
            cache.touch(key, PRESENCE_TTL)
    except Exception as e:  # cache fora do ar não pode derrubar o chat
        logger.warning(f'Presença indisponível: {e}')


def refresh_presence(match_id, user_id):
    try:
        if not _cache().touch(_key(match_id, user_id), PRESENCE_TTL):
            mark_present(match_id, user_id)
    except Exception as e:
        logger.warning(f'Presença indisponível: {e}')


def mark_absent(match_id, user_id):
    cache, key = _cache(), _key(match_id, user_id)
    try:
        remaining = cache.decr(key)
        if remaining <= 0:
            cache.delete(key)
    except ValueError:
        pass  # chave já expirou
    except Exception as e:
        logger.warning(f'Presença indisponível: {e}')


def is_present(match_id, user_id) -> bool:
    try:
        return (_cache().get(_key(match_id, user_id)) or 0) > 0
    except Exception as e:
        logger.warning(f'Presença indisponível: {e}')
        return False  # na dúvida, envia o push
