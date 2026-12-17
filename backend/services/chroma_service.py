from pathlib import Path
from typing import Any, Dict, List, Optional

import chromadb
from django.conf import settings

_client_cache: Dict[str, Any] = {}


class VectorStoreError(Exception):
    """Raised when ChromaDB initialization, indexing, or querying fails."""


def resolve_vector_store_dir(persist_directory: Optional[str | Path] = None) -> str:
    """Resolve the persistent ChromaDB directory path."""
    path = persist_directory or getattr(
        settings, 'VECTOR_STORE_DIR', Path(settings.BASE_DIR) / 'vector_store'
    )
    resolved = Path(path)
    resolved.mkdir(parents=True, exist_ok=True)
    return str(resolved)


def resolve_collection_name(collection_name: Optional[str] = None) -> str:
    return collection_name or getattr(
        settings, 'CHROMA_COLLECTION_NAME', 'nexacart_product_knowledge'
    )


def reset_chroma_client_cache() -> None:
    """Clear cached ChromaDB PersistentClient instances (useful in tests)."""
    _client_cache.clear()


def get_chroma_client(persist_directory: Optional[str | Path] = None):
    """Initialize or reuse a persistent local ChromaDB client."""
    store_path = resolve_vector_store_dir(persist_directory)
    if store_path in _client_cache:
        return _client_cache[store_path]

    try:
        client = chromadb.PersistentClient(path=store_path)
    except Exception as exc:
        raise VectorStoreError(
            f'Failed to initialize ChromaDB PersistentClient at "{store_path}": {exc}'
        ) from exc

    _client_cache[store_path] = client
    return client


def get_or_create_collection(
    persist_directory: Optional[str | Path] = None,
    collection_name: Optional[str] = None,
    client=None,
):
    """Retrieve or create the cosine-similarity ChromaDB collection."""
    active_client = client or get_chroma_client(persist_directory)
    name = resolve_collection_name(collection_name)
    try:
        return active_client.get_or_create_collection(
            name=name,
            metadata={'hnsw:space': 'cosine'},
        )
    except Exception as exc:
        raise VectorStoreError(
            f'Failed to get or create ChromaDB collection "{name}": {exc}'
        ) from exc


def build_chunk_id(document_id: int, chunk_index: int) -> str:
    """Return a deterministic ChromaDB ID for a document chunk."""
    return f'document_{int(document_id)}_chunk_{int(chunk_index)}'


def _build_chunk_metadata(
    chunk: dict,
    document_title: str,
    product_name: str,
) -> Dict[str, Any]:
    """Convert chunk metadata into Chroma-compatible scalar values (no nulls)."""
    metadata: Dict[str, Any] = {
        'document_id': int(chunk['document_id']),
        'product_id': int(chunk['product_id']),
        'chunk_index': int(chunk['chunk_index']),
        'document_title': str(document_title),
        'product_name': str(product_name),
    }
    if chunk.get('page_number') is not None:
        metadata['page_number'] = int(chunk['page_number'])
    return metadata


def upsert_document_chunks(
    chunks: List[dict],
    embeddings: List[List[float]],
    document_title: str,
    product_name: str,
    persist_directory: Optional[str | Path] = None,
    collection_name: Optional[str] = None,
    client=None,
) -> int:
    """Store chunk IDs, texts, embeddings, and scalar metadata in ChromaDB."""
    if len(chunks) != len(embeddings):
        raise VectorStoreError(
            'Chunk count does not match generated embedding vector count.'
        )
    if not chunks:
        return 0

    collection = get_or_create_collection(
        persist_directory=persist_directory,
        collection_name=collection_name,
        client=client,
    )

    ids = [
        build_chunk_id(chunk['document_id'], chunk['chunk_index'])
        for chunk in chunks
    ]
    documents = [str(chunk['chunk_text']) for chunk in chunks]
    metadatas = [
        _build_chunk_metadata(chunk, document_title=document_title, product_name=product_name)
        for chunk in chunks
    ]

    try:
        collection.upsert(
            ids=ids,
            documents=documents,
            embeddings=embeddings,
            metadatas=metadatas,
        )
    except Exception as exc:
        raise VectorStoreError(f'Failed to store chunks in ChromaDB: {exc}') from exc

    return len(ids)


def replace_document_chunks(
    document_id: int,
    chunks: List[dict],
    embeddings: List[List[float]],
    document_title: str,
    product_name: str,
    persist_directory: Optional[str | Path] = None,
    collection_name: Optional[str] = None,
    client=None,
) -> int:
    """Safely replace chunks for a document without losing prior data on upsert failure."""
    collection = get_or_create_collection(
        persist_directory=persist_directory,
        collection_name=collection_name,
        client=client,
    )
    existing_ids = set(
        collection.get(where={'document_id': int(document_id)}, include=[]).get('ids')
        or []
    )
    new_ids = {
        build_chunk_id(chunk['document_id'], chunk['chunk_index'])
        for chunk in chunks
    }

    count = upsert_document_chunks(
        chunks=chunks,
        embeddings=embeddings,
        document_title=document_title,
        product_name=product_name,
        persist_directory=persist_directory,
        collection_name=collection_name,
        client=client,
    )

    stale_ids = sorted(existing_ids - new_ids)
    if stale_ids:
        try:
            collection.delete(ids=stale_ids)
        except Exception as exc:
            raise VectorStoreError(
                f'Failed to prune stale ChromaDB chunks for document {document_id}: {exc}'
            ) from exc

    return count


def delete_document_chunks(
    document_id: int,
    persist_directory: Optional[str | Path] = None,
    collection_name: Optional[str] = None,
    client=None,
) -> None:
    """Remove all indexed chunks associated with a given document ID."""
    collection = get_or_create_collection(
        persist_directory=persist_directory,
        collection_name=collection_name,
        client=client,
    )
    try:
        collection.delete(where={'document_id': int(document_id)})
    except Exception as exc:
        raise VectorStoreError(
            f'Failed to delete ChromaDB chunks for document {document_id}: {exc}'
        ) from exc


def delete_product_chunks(
    product_id: int,
    persist_directory: Optional[str | Path] = None,
    collection_name: Optional[str] = None,
    client=None,
) -> None:
    """Remove all indexed chunks associated with a given product ID."""
    collection = get_or_create_collection(
        persist_directory=persist_directory,
        collection_name=collection_name,
        client=client,
    )
    try:
        collection.delete(where={'product_id': int(product_id)})
    except Exception as exc:
        raise VectorStoreError(
            f'Failed to delete ChromaDB chunks for product {product_id}: {exc}'
        ) from exc


def query_similar_chunks(
    query_embedding: List[float],
    top_k: int = 5,
    product_id: Optional[int] = None,
    product_ids: Optional[List[int]] = None,
    document_id: Optional[int] = None,
    persist_directory: Optional[str | Path] = None,
    collection_name: Optional[str] = None,
    client=None,
) -> List[dict]:
    """Query ChromaDB for semantically similar chunks with optional filters."""
    if not query_embedding or top_k <= 0:
        return []
    if product_ids is not None and len(product_ids) == 0:
        return []

    collection = get_or_create_collection(
        persist_directory=persist_directory,
        collection_name=collection_name,
        client=client,
    )

    filters = []
    if product_id is not None:
        filters.append({'product_id': int(product_id)})
    elif product_ids is not None:
        filters.append({'product_id': {'$in': [int(pid) for pid in product_ids]}})
    if document_id is not None:
        filters.append({'document_id': int(document_id)})

    where_clause: Optional[Dict[str, Any]] = None
    if len(filters) == 1:
        where_clause = filters[0]
    elif len(filters) > 1:
        where_clause = {'$and': filters}

    if where_clause is not None:
        matching_count = len(
            collection.get(where=where_clause, include=[]).get('ids') or []
        )
    else:
        matching_count = collection.count()

    if matching_count == 0:
        return []

    try:
        results = collection.query(
            query_embeddings=[query_embedding],
            n_results=min(int(top_k), matching_count),
            where=where_clause,
            include=['documents', 'metadatas', 'distances'],
        )
    except Exception as exc:
        raise VectorStoreError(f'ChromaDB semantic search failed: {exc}') from exc

    documents = (results.get('documents') or [[]])[0]
    metadatas = (results.get('metadatas') or [[]])[0]
    distances = (results.get('distances') or [[]])[0]

    formatted: List[dict] = []
    for text, meta, distance in zip(documents, metadatas, distances):
        meta = meta or {}
        dist_val = float(distance)
        formatted.append(
            {
                'chunk_text': text,
                'document_id': meta.get('document_id'),
                'document_title': meta.get('document_title', ''),
                'product_id': meta.get('product_id'),
                'product_name': meta.get('product_name', ''),
                'chunk_index': meta.get('chunk_index'),
                'page_number': meta.get('page_number'),
                'distance': round(dist_val, 6),
                'similarity_score': round(1.0 - dist_val, 6),
            }
        )

    return formatted
