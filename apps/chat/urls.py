from django.urls import path
from . import views

urlpatterns = [
    path('current/', views.CurrentChatView.as_view(), name='chat-current'),
    path('<int:match_id>/messages/', views.MessageListView.as_view(), name='chat-messages'),
    path('<int:match_id>/dates/', views.DateProposalView.as_view(), name='chat-dates'),
    path('<int:match_id>/dates/<int:message_id>/', views.DateResponseView.as_view(), name='chat-date-response'),
    path('<int:match_id>/pair-question/', views.PairQuestionView.as_view(), name='chat-pair-question'),
]
