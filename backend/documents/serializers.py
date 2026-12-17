import os

from rest_framework import serializers

from products.models import Product

from .models import Document, validate_document_file


class DocumentListSerializer(serializers.ModelSerializer):
    """Metadata, extraction status, and indexing status serializer."""

    product_name = serializers.CharField(source='product.name', read_only=True)
    file_name = serializers.SerializerMethodField()
    uploaded_by_username = serializers.CharField(
        source='uploaded_by.username',
        read_only=True,
        default=None,
    )

    class Meta:
        model = Document
        fields = (
            'id',
            'product',
            'product_name',
            'title',
            'description',
            'file_name',
            'file_type',
            'page_count',
            'status',
            'error_message',
            'indexing_status',
            'indexed_at',
            'indexing_error',
            'uploaded_by',
            'uploaded_by_username',
            'created_at',
            'updated_at',
        )

    def get_file_name(self, obj):
        if obj.file and obj.file.name:
            return os.path.basename(obj.file.name)
        return ''


class DocumentDetailSerializer(DocumentListSerializer):
    """Detailed admin serializer including extracted text."""

    class Meta(DocumentListSerializer.Meta):
        fields = DocumentListSerializer.Meta.fields + ('extracted_text',)


class DocumentIndexStatusSerializer(serializers.ModelSerializer):
    """Serializer for document vector indexing status and error details."""

    class Meta:
        model = Document
        fields = (
            'id',
            'title',
            'product',
            'status',
            'indexing_status',
            'indexed_at',
            'indexing_error',
        )


class DocumentUploadSerializer(serializers.ModelSerializer):
    """Serializer for uploading a product document via multipart/form-data."""

    product = serializers.PrimaryKeyRelatedField(queryset=Product.objects.all())
    file = serializers.FileField(write_only=True, validators=[validate_document_file])

    class Meta:
        model = Document
        fields = ('id', 'product', 'title', 'description', 'file')

    def validate_title(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Document title cannot be blank.')
        return cleaned


class KnowledgeSearchSerializer(serializers.Serializer):
    """Serializer for validating semantic knowledge-base search queries."""

    query = serializers.CharField(required=True, allow_blank=False)
    product_id = serializers.IntegerField(required=False, allow_null=True, min_value=1)
    top_k = serializers.IntegerField(required=False, default=5, min_value=1, max_value=20)

    def validate_query(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Search query cannot be blank.')
        return cleaned

    def validate_product_id(self, value):
        if value is not None and not Product.objects.filter(pk=value).exists():
            raise serializers.ValidationError(
                f'Product with ID {value} does not exist.'
            )
        return value
