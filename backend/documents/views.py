from django.shortcuts import get_object_or_404
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import BasePermission, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from products.models import Product
from services.document_service import process_document
from services.indexing_service import (
    IndexingError,
    index_document,
    search_knowledge_base,
)

from .models import Document
from .serializers import (
    DocumentDetailSerializer,
    DocumentIndexStatusSerializer,
    DocumentListSerializer,
    DocumentUploadSerializer,
    KnowledgeSearchSerializer,
)


class IsStaffOrSuperUser(BasePermission):
    """Allow access only to authenticated staff or superuser accounts."""

    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and (request.user.is_staff or request.user.is_superuser)
        )


class DocumentViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.RetrieveModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """Admin-only endpoints for uploading, indexing, inspecting, and deleting documents."""

    queryset = Document.objects.select_related('product', 'uploaded_by').all()
    permission_classes = [IsAuthenticated, IsStaffOrSuperUser]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_serializer_class(self):
        if self.action == 'create':
            return DocumentUploadSerializer
        if self.action == 'retrieve':
            return DocumentDetailSerializer
        if self.action in ('index', 'reindex', 'index_status'):
            return DocumentIndexStatusSerializer
        return DocumentListSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        document = serializer.save(
            uploaded_by=request.user,
            status=Document.Status.PENDING,
        )
        process_document(document)
        response_serializer = DocumentListSerializer(document)
        return Response(response_serializer.data, status=status.HTTP_201_CREATED)

    def _run_indexing(self, document):
        try:
            updated_doc = index_document(document.id)
        except IndexingError as exc:
            document.refresh_from_db()
            payload = DocumentIndexStatusSerializer(document).data
            payload['detail'] = str(exc)
            return Response(payload, status=status.HTTP_400_BAD_REQUEST)

        return Response(
            DocumentIndexStatusSerializer(updated_doc).data,
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=['post'], url_path='index')
    def index(self, request, pk=None):
        """Chunk, embed, and index a completed document into ChromaDB."""
        document = self.get_object()
        return self._run_indexing(document)

    @action(detail=True, methods=['post'], url_path='reindex')
    def reindex(self, request, pk=None):
        """Rebuild chunks and embeddings in ChromaDB for an existing document."""
        document = self.get_object()
        return self._run_indexing(document)

    @action(detail=True, methods=['get'], url_path='index-status')
    def index_status(self, request, pk=None):
        """Return indexing status, timestamp, and any indexing error."""
        document = self.get_object()
        return Response(
            DocumentIndexStatusSerializer(document).data,
            status=status.HTTP_200_OK,
        )


class ProductDocumentListView(APIView):
    """Admin-only endpoint to list all documents attached to a specific product."""

    permission_classes = [IsAuthenticated, IsStaffOrSuperUser]

    def get(self, request, product_id):
        product = get_object_or_404(Product, pk=product_id)
        documents = Document.objects.select_related('product', 'uploaded_by').filter(
            product=product
        )
        serializer = DocumentListSerializer(documents, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class KnowledgeSearchView(APIView):
    """Admin-only semantic search endpoint across indexed product knowledge chunks."""

    permission_classes = [IsAuthenticated, IsStaffOrSuperUser]

    def post(self, request):
        serializer = KnowledgeSearchSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        query = serializer.validated_data['query']
        product_id = serializer.validated_data.get('product_id')
        top_k = serializer.validated_data.get('top_k', 5)

        try:
            results = search_knowledge_base(
                query=query,
                product_id=product_id,
                top_k=top_k,
            )
        except IndexingError as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response(
            {
                'query': query,
                'product_id': product_id,
                'count': len(results),
                'results': results,
            },
            status=status.HTTP_200_OK,
        )
