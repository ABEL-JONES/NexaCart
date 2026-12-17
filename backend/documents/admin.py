from django.contrib import admin

from services.document_service import process_document
from services.indexing_service import IndexingError, index_document

from .models import Document


@admin.action(description='Index selected completed documents in ChromaDB')
def index_selected_documents(modeladmin, request, queryset):
    for document in queryset:
        try:
            index_document(document.id)
        except IndexingError:
            pass


@admin.register(Document)
class DocumentAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'title',
        'product',
        'file_type',
        'status',
        'indexing_status',
        'page_count',
        'uploaded_by',
        'indexed_at',
        'created_at',
    )
    list_filter = ('status', 'indexing_status', 'file_type', 'product', 'created_at')
    search_fields = (
        'title',
        'description',
        'product__name',
        'product__brand',
        'error_message',
        'indexing_error',
        'uploaded_by__username',
    )
    readonly_fields = (
        'file_type',
        'status',
        'page_count',
        'extracted_text',
        'error_message',
        'indexing_status',
        'indexed_at',
        'indexing_error',
        'uploaded_by',
        'created_at',
        'updated_at',
    )
    actions = [index_selected_documents]

    def save_model(self, request, obj, form, change):
        if not change:
            obj.uploaded_by = request.user
            obj.status = Document.Status.PENDING
        super().save_model(request, obj, form, change)
        if not change or 'file' in form.changed_data:
            process_document(obj)
