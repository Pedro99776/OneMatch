from django.urls import path

from .views import BlockDeleteView, BlockListCreateView, ReportCreateView

urlpatterns = [
    path('blocks/', BlockListCreateView.as_view(), name='blocks'),
    path('blocks/<int:user_id>/', BlockDeleteView.as_view(), name='block_delete'),
    path('reports/', ReportCreateView.as_view(), name='reports'),
]
