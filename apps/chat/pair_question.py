"""
Pergunta a dois: nas primeiras 48 h do match os dois respondem a mesma
pergunta, e as respostas só aparecem quando os dois responderam. Quebra o gelo
sem depender de quem fala primeiro.

A pergunta sai de uma lista fixa (pelo id do match), então não precisa de
tabela própria: só as respostas são guardadas.
"""
from datetime import timedelta

from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.matching.models import Match

from . import events
from .models import PairAnswer

WINDOW = timedelta(hours=48)
ANSWER_MAX = 280

QUESTIONS = [
    'Qual foi a melhor coisa que você comeu este ano?',
    'Se amanhã fosse um dia inteiro livre, o que você faria?',
    'Qual música você coloca para se animar?',
    'Qual lugar da sua cidade todo mundo deveria conhecer?',
    'Qual é a sua opinião impopular mais forte?',
    'O que você aprendeu recentemente que te surpreendeu?',
    'Viagem dos sonhos: para onde e por quanto tempo?',
    'Que mania sua as pessoas só descobrem depois de um tempo?',
    'Qual filme ou série você reveria agora sem pensar duas vezes?',
    'Qual foi a última coisa que te fez rir alto?',
]


class PairQuestionError(Exception):
    def __init__(self, detail, status=400):
        super().__init__(detail)
        self.detail = detail
        self.status = status


def question_for(match_id):
    return QUESTIONS[match_id % len(QUESTIONS)]


def build_state(question, deadline, mine, theirs, now=None):
    """
    O que uma das pessoas vê. A resposta da outra só vem quando as duas
    existem. Passado o prazo sem as duas respostas, a pergunta some (None).
    """
    now = now or timezone.now()
    revealed = bool(mine and theirs)
    if not revealed and now >= deadline:
        return None
    return {
        'question': question,
        'deadline': deadline.isoformat(),
        'my_answer': mine or None,
        'their_answer': theirs if revealed else None,
        'they_answered': bool(theirs),
        'revealed': revealed,
    }


def state_for(match, user_id, answers):
    """answers: {user_id: texto} de quem já respondeu."""
    other_id = match.user_2_id if match.user_1_id == user_id else match.user_1_id
    return build_state(
        question_for(match.id), match.created_at + WINDOW,
        answers.get(user_id), answers.get(other_id),
    )


def answer(user, match_id, text):
    text = str(text or '').strip()
    if not text:
        raise PairQuestionError('Escreva sua resposta.')
    if len(text) > ANSWER_MAX:
        raise PairQuestionError(f'A resposta pode ter no máximo {ANSWER_MAX} caracteres.')

    match = Match.objects.filter(id=match_id, status='active').first()
    if not match:
        raise PairQuestionError('Este match foi encerrado.', 409)
    if user.id not in (match.user_1_id, match.user_2_id):
        raise PairQuestionError('Acesso negado ou chat não existe.', 403)
    deadline = match.created_at + WINDOW
    if timezone.now() >= deadline:
        raise PairQuestionError('O prazo da pergunta a dois acabou.', 409)

    question = question_for(match.id)
    try:
        with transaction.atomic():
            PairAnswer.objects.create(match=match, user=user, question=question, text=text)
    except IntegrityError:
        raise PairQuestionError('Você já respondeu.', 409)

    answers = dict(PairAnswer.objects.filter(match=match).values_list('user_id', 'text'))
    other_id = match.other_user_id(user.id)
    revealed = len(answers) == 2

    event = {
        'type': 'pair_question_status',
        'question': question,
        'deadline': deadline.isoformat(),
        'answers': {str(uid): t for uid, t in answers.items()},
    }
    notice = {'type': 'pair_question', 'match_id': match.id}
    profile = getattr(user, 'profile', None)
    name = (profile.display_name if profile else '') or 'Seu match'
    body = (
        'As respostas da pergunta a dois foram reveladas.' if revealed
        else f'{name} respondeu a pergunta a dois. Responda para ver.'
    )
    push = ('Pergunta a dois', body, {'type': 'new_message', 'match_id': str(match.id)})
    events.after_commit(events.announce, match.id, other_id, event, notice, push)
    return state_for(match, user.id, answers)
