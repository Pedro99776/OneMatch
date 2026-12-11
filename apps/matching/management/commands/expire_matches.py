from django.core.management.base import BaseCommand
from django.utils import timezone

from apps.matching.models import Match
from apps.matching.rules import FIRST_MESSAGE_WINDOW
from apps.matching.services import expire_match_if_due


class Command(BaseCommand):
    help = (
        'Expira matches em que ninguém mandou a primeira mensagem no prazo. '
        'A expiração também acontece sozinha quando um dos dois abre o app; '
        'este comando garante a liberação mesmo se ninguém abrir (ex.: Cloud Scheduler a cada hora).'
    )

    def handle(self, *args, **options):
        cutoff = timezone.now() - FIRST_MESSAGE_WINDOW
        expired = sum(
            1 for match in Match.objects.filter(status='active', created_at__lt=cutoff)
            if expire_match_if_due(match)
        )
        self.stdout.write(self.style.SUCCESS(f'{expired} match(es) expirado(s).'))
