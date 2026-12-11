"""
Regras de tempo do Match Único. Centralizadas aqui para ajustar
num lugar só.
"""
from datetime import timedelta

# Se ninguém mandar mensagem nesse prazo, o match expira e os dois voltam ao feed
FIRST_MESSAGE_WINDOW = timedelta(hours=48)

# Sem mensagens por esse tempo, o app avisa que o match está parado
STALE_AFTER = timedelta(days=7)

# Depois que um match acaba, os dois não se veem no feed por um tempo
REENCOUNTER_COOLDOWN = {
    'unmatched': timedelta(days=90),
    'expired': timedelta(days=30),
}
