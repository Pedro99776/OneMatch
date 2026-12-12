from django.urls import path
from .views import (
    CurrentMatchView, GiveLikeView, LastEndedMatchView, PassView, ReceivedLikesView, SentLikesView, UnmatchView,
)

urlpatterns = [
    path('like/', GiveLikeView.as_view(), name='give_like'),
    path('pass/', PassView.as_view(), name='give_pass'),
    path('likes/received/', ReceivedLikesView.as_view(), name='likes_received'),
    path('likes/sent/', SentLikesView.as_view(), name='likes_sent'),
    path('current/', CurrentMatchView.as_view(), name='current_match'),
    path('last-ended/', LastEndedMatchView.as_view(), name='last_ended_match'),
    path('<int:match_id>/unmatch/', UnmatchView.as_view(), name='unmatch'),
]
