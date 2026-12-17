import os
import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.files.storage import storages
from django.db import models
from django.db.models.signals import post_delete
from django.dispatch import receiver
from django.utils.text import slugify

ALLOWED_DOCUMENT_EXTENSIONS = {'.pdf', '.txt'}
MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024  # 10 MB


def get_private_document_storage():
    """Return the configured private storage backend for uploaded documents."""
    return storages['private_documents']


def validate_document_file(uploaded_file):
    """Validate document extension, size, and basic file content signature."""
    if not uploaded_file:
        return

    filename = uploaded_file.name or ''
    ext = os.path.splitext(filename)[1].lower()
    if ext not in ALLOWED_DOCUMENT_EXTENSIONS:
        allowed = ', '.join(sorted(ALLOWED_DOCUMENT_EXTENSIONS))
        raise ValidationError(
            f'Unsupported file extension "{ext}". Allowed types: {allowed}.'
        )

    if uploaded_file.size > MAX_DOCUMENT_SIZE_BYTES:
        raise ValidationError('Document file size must not exceed 10 MB.')

    # Inspect file content signature to reject spoofed extensions.
    file_obj = uploaded_file.file
    current_pos = file_obj.tell() if hasattr(file_obj, 'tell') else 0
    try:
        if hasattr(file_obj, 'seek'):
            file_obj.seek(0)
        sample = file_obj.read(4096)
    finally:
        if hasattr(file_obj, 'seek'):
            file_obj.seek(current_pos)

    if ext == '.pdf':
        if not sample.lstrip().startswith(b'%PDF-'):
            raise ValidationError(
                'Invalid PDF file. File content does not match a valid PDF header.'
            )
    elif ext == '.txt':
        if b'\x00' in sample or sample.lstrip().startswith(b'%PDF-'):
            raise ValidationError(
                'Invalid TXT file. Binary or non-text content is not allowed.'
            )


def document_upload_path(instance, filename):
    """Build a safe, product-scoped relative path preventing traversal."""
    base_name = os.path.basename(filename or 'document')
    stem, ext = os.path.splitext(base_name)
    safe_stem = slugify(stem)[:60] or 'document'
    safe_ext = ext.lower() if ext.lower() in ALLOWED_DOCUMENT_EXTENSIONS else '.txt'
    unique_prefix = uuid.uuid4().hex[:12]
    product_folder = f'product_{instance.product_id or "unassigned"}'
    return f'documents/{product_folder}/{unique_prefix}_{safe_stem}{safe_ext}'


class Document(models.Model):
    """Uploaded product knowledge document (PDF or TXT) and extracted text."""

    class FileType(models.TextChoices):
        PDF = 'PDF', 'PDF'
        TXT = 'TXT', 'TXT'

    class Status(models.TextChoices):
        PENDING = 'PENDING', 'Pending'
        PROCESSING = 'PROCESSING', 'Processing'
        COMPLETED = 'COMPLETED', 'Completed'
        FAILED = 'FAILED', 'Failed'

    class IndexingStatus(models.TextChoices):
        PENDING = 'PENDING', 'Pending'
        PROCESSING = 'PROCESSING', 'Processing'
        INDEXED = 'INDEXED', 'Indexed'
        FAILED = 'FAILED', 'Failed'

    product = models.ForeignKey(
        'products.Product',
        on_delete=models.CASCADE,
        related_name='documents',
    )
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    file = models.FileField(
        upload_to=document_upload_path,
        storage=get_private_document_storage,
        validators=[validate_document_file],
    )
    file_type = models.CharField(
        max_length=10,
        choices=FileType.choices,
        blank=True,
    )
    extracted_text = models.TextField(blank=True)
    page_count = models.PositiveIntegerField(null=True, blank=True)
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
    )
    error_message = models.TextField(blank=True)
    indexing_status = models.CharField(
        max_length=20,
        choices=IndexingStatus.choices,
        default=IndexingStatus.PENDING,
    )
    indexed_at = models.DateTimeField(null=True, blank=True)
    indexing_error = models.TextField(blank=True)
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='uploaded_documents',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.title} ({self.product.name})'

    def save(self, *args, **kwargs):
        if self.title:
            self.title = self.title.strip()
        if not self.file_type and self.file and self.file.name:
            ext = os.path.splitext(self.file.name)[1].lower()
            if ext == '.pdf':
                self.file_type = self.FileType.PDF
            elif ext == '.txt':
                self.file_type = self.FileType.TXT
        super().save(*args, **kwargs)


@receiver(post_delete, sender=Document)
def delete_document_file_on_record_delete(sender, instance, **kwargs):
    """Remove stored file and ChromaDB chunks when a Document record is deleted."""
    if instance.file and instance.file.name:
        storage = instance.file.storage
        if storage.exists(instance.file.name):
            storage.delete(instance.file.name)

    from pathlib import Path
    from services.chroma_service import delete_document_chunks

    store_dir = Path(
        getattr(settings, 'VECTOR_STORE_DIR', Path(settings.BASE_DIR) / 'vector_store')
    )
    if (store_dir / 'chroma.sqlite3').exists():
        delete_document_chunks(document_id=instance.id, persist_directory=store_dir)


@receiver(post_delete, sender='products.Product')
def delete_product_chunks_on_product_delete(sender, instance, **kwargs):
    """Remove all ChromaDB chunks for a product when the product is deleted."""
    from pathlib import Path
    from services.chroma_service import delete_product_chunks

    store_dir = Path(
        getattr(settings, 'VECTOR_STORE_DIR', Path(settings.BASE_DIR) / 'vector_store')
    )
    if (store_dir / 'chroma.sqlite3').exists():
        delete_product_chunks(product_id=instance.id, persist_directory=store_dir)
