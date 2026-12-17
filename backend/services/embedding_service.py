import threading
from typing import List, Optional

from django.conf import settings

_model_lock = threading.Lock()
_cached_model = None
_cached_model_name: Optional[str] = None


class EmbeddingError(Exception):
    """Raised when loading the embedding model or encoding text fails."""


def _resolve_model_name(model_name: Optional[str] = None) -> str:
    return model_name or getattr(
        settings, 'EMBEDDING_MODEL_NAME', 'sentence-transformers/all-MiniLM-L6-v2'
    )


def get_embedding_model(model_name: Optional[str] = None):
    """Load the local SentenceTransformer model once and cache it for reuse."""
    global _cached_model, _cached_model_name
    target_name = _resolve_model_name(model_name)

    if _cached_model is not None and _cached_model_name == target_name:
        return _cached_model

    with _model_lock:
        if _cached_model is not None and _cached_model_name == target_name:
            return _cached_model

        try:
            from sentence_transformers import SentenceTransformer

            try:
                # Prefer local Hugging Face cache to avoid network checks on cold load.
                model = SentenceTransformer(target_name, local_files_only=True)
            except Exception:
                model = SentenceTransformer(target_name)
        except Exception as exc:
            raise EmbeddingError(
                f'Failed to load local embedding model "{target_name}": {exc}'
            ) from exc

        _cached_model = model
        _cached_model_name = target_name
        return _cached_model


def generate_embeddings(
    texts: List[str],
    batch_size: int = 32,
    normalize: bool = True,
    model=None,
) -> List[List[float]]:
    """Generate numerical embedding vectors for a batch of text strings."""
    if not texts:
        return []

    for item in texts:
        if not isinstance(item, str) or not item.strip():
            raise EmbeddingError('Cannot generate embeddings for empty text input.')

    active_model = model if model is not None else get_embedding_model()

    try:
        raw_vectors = active_model.encode(
            texts,
            batch_size=batch_size,
            normalize_embeddings=normalize,
            show_progress_bar=False,
        )
    except Exception as exc:
        raise EmbeddingError(f'Failed to generate embeddings: {exc}') from exc

    return [[float(value) for value in vector] for vector in raw_vectors]
