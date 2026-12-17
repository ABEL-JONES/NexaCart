import re
from typing import List, Optional, Tuple

PAGE_MARKER_PATTERN = re.compile(r'^---\s*Page\s+(\d+)\s*---\s*$', re.MULTILINE)
WORD_PATTERN = re.compile(r'\S+')

DEFAULT_TARGET_WORDS = 500
DEFAULT_OVERLAP_WORDS = 80


def _split_into_page_sections(text: str) -> List[Tuple[Optional[int], str]]:
    """Split extracted text into (page_number, section_text) pairs."""
    matches = list(PAGE_MARKER_PATTERN.finditer(text))
    if not matches:
        return [(None, text)]

    sections: List[Tuple[Optional[int], str]] = []
    # Include any text before the first marker if present.
    leading = text[: matches[0].start()].strip()
    if leading:
        sections.append((None, leading))

    for index, match in enumerate(matches):
        page_number = int(match.group(1))
        section_start = match.end()
        section_end = (
            matches[index + 1].start() if index + 1 < len(matches) else len(text)
        )
        section_text = text[section_start:section_end].strip()
        if section_text:
            sections.append((page_number, section_text))

    return sections


def chunk_document_text(
    text: str,
    document_id: int,
    product_id: int,
    target_words: int = DEFAULT_TARGET_WORDS,
    overlap_words: int = DEFAULT_OVERLAP_WORDS,
) -> List[dict]:
    """Split extracted document text into overlapping word-bounded chunks."""
    if target_words <= 0:
        raise ValueError('target_words must be a positive integer.')
    if overlap_words < 0 or overlap_words >= target_words:
        raise ValueError('overlap_words must be >= 0 and less than target_words.')

    if not text or not text.strip():
        return []

    sections = _split_into_page_sections(text)
    if not sections:
        return []

    chunks: List[dict] = []
    step = target_words - overlap_words
    chunk_index = 0

    for page_number, section_text in sections:
        tokens = list(WORD_PATTERN.finditer(section_text))
        if not tokens:
            continue

        total_words = len(tokens)
        start = 0

        while start < total_words:
            end = min(start + target_words, total_words)
            chunk_text = section_text[
                tokens[start].start() : tokens[end - 1].end()
            ].strip()

            if chunk_text:
                chunks.append(
                    {
                        'chunk_text': chunk_text,
                        'chunk_index': chunk_index,
                        'page_number': page_number,
                        'document_id': document_id,
                        'product_id': product_id,
                    }
                )
                chunk_index += 1

            if end == total_words:
                break
            start += step

    return chunks
