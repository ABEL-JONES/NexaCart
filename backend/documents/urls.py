from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import DocumentViewSet, KnowledgeSearchView, ProductDocumentListView

app_name = 'documents'

router = DefaultRouter()
router.register('documents', DocumentViewSet, basename='document')

urlpatterns = [
    path('', include(router.urls)),
    path(
        'products/<int:product_id>/documents/',
        ProductDocumentListView.as_view(),
        name='product-documents',
    ),
    path(
        'knowledge/search/',
        KnowledgeSearchView.as_view(),
        name='knowledge-search',
    ),
]
