from pathlib import Path
from typing import List, Optional

from django.conf import settings
from django.utils import timezone

from documents.models import Document
from services.chroma_service import (
    delete_document_chunks,
    query_similar_chunks,
    replace_document_chunks,
)
from services.chunking_service import chunk_document_text
from services.embedding_service import generate_embeddings


class IndexingError(Exception):
    """Raised when indexing a document or searching the knowledge base fails."""


def index_document(
    document_id: int,
    embedder=None,
    persist_directory: Optional[str | Path] = None,
    collection_name: Optional[str] = None,
    client=None,
) -> Document:
    """Chunk, embed, and index a completed Document into ChromaDB."""
    document = Document.objects.select_related('product').get(pk=document_id)

    if document.status != Document.Status.COMPLETED:
        error_msg = (
            f'Document cannot be indexed because extraction status is "{document.status}".'
        )
        document.indexing_status = Document.IndexingStatus.FAILED
        document.indexing_error = error_msg
        document.save(update_fields=['indexing_status', 'indexing_error', 'updated_at'])
        raise IndexingError(error_msg)

    if not document.extracted_text or not document.extracted_text.strip():
        error_msg = 'Document has no extractable text to index.'
        document.indexing_status = Document.IndexingStatus.FAILED
        document.indexing_error = error_msg
        document.save(update_fields=['indexing_status', 'indexing_error', 'updated_at'])
        raise IndexingError(error_msg)

    document.indexing_status = Document.IndexingStatus.PROCESSING
    document.indexing_error = ''
    document.save(update_fields=['indexing_status', 'indexing_error', 'updated_at'])

    try:
        chunks = chunk_document_text(
            text=document.extracted_text,
            document_id=document.id,
            product_id=document.product_id,
        )
        if not chunks:
            raise IndexingError('No non-empty text chunks were generated.')

        embed_fn = embedder or generate_embeddings
        embeddings = embed_fn([chunk['chunk_text'] for chunk in chunks])

        replace_document_chunks(
            document_id=document.id,
            chunks=chunks,
            embeddings=embeddings,
            document_title=document.title,
            product_name=document.product.name,
            persist_directory=persist_directory,
            collection_name=collection_name,
            client=client,
        )
    except Exception as exc:
        document.indexing_status = Document.IndexingStatus.FAILED
        document.indexing_error = str(exc)
        document.save(update_fields=['indexing_status', 'indexing_error', 'updated_at'])
        raise IndexingError(str(exc)) from exc

    document.indexing_status = Document.IndexingStatus.INDEXED
    document.indexed_at = timezone.now()
    document.indexing_error = ''
    document.save(
        update_fields=['indexing_status', 'indexed_at', 'indexing_error', 'updated_at']
    )
    return document


def search_knowledge_base(
    query: str,
    product_id: Optional[int] = None,
    product_ids: Optional[List[int]] = None,
    top_k: int = 5,
    embedder=None,
    persist_directory: Optional[str | Path] = None,
    collection_name: Optional[str] = None,
    client=None,
) -> List[dict]:
    """Embed a natural-language query and return top matching chunks from ChromaDB."""
    if not isinstance(query, str) or not query.strip():
        raise IndexingError('Search query cannot be empty.')
    if product_ids is not None and len(product_ids) == 0:
        return []

    embed_fn = embedder or generate_embeddings
    query_vectors = embed_fn([query.strip()])
    if not query_vectors:
        return []

    return query_similar_chunks(
        query_embedding=query_vectors[0],
        top_k=top_k,
        product_id=product_id,
        product_ids=product_ids,
        persist_directory=persist_directory,
        collection_name=collection_name,
        client=client,
    )


def remove_document_from_vector_store(
    document_id: int,
    persist_directory: Optional[str | Path] = None,
) -> None:
    """Safely remove a deleted document's chunks if the vector store exists."""
    target_dir = Path(
        persist_directory
        or getattr(settings, 'VECTOR_STORE_DIR', Path(settings.BASE_DIR) / 'vector_store')
    )
    if target_dir.exists():
        delete_document_chunks(document_id=document_id, persist_directory=target_dir)
