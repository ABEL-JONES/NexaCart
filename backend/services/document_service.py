from dataclasses import dataclass
from typing import Optional

from pypdf import PdfReader
from pypdf.errors import PdfReadError

from documents.models import Document


class DocumentExtractionError(Exception):
    """Raised when text cannot be extracted from an uploaded document."""


@dataclass(frozen=True)
class ExtractionResult:
    """Container for extracted document text and optional page count."""

    text: str
    page_count: Optional[int] = None


def extract_pdf_text(file_stream) -> ExtractionResult:
    """Extract text and page count from a PDF stream while preserving page boundaries."""
    try:
        reader = PdfReader(file_stream)
    except PdfReadError as exc:
        raise DocumentExtractionError(f'Corrupt or unreadable PDF file: {exc}') from exc
    except Exception as exc:
        raise DocumentExtractionError(f'Failed to open PDF file: {exc}') from exc

    if reader.is_encrypted:
        raise DocumentExtractionError(
            'Encrypted or password-protected PDF files are not supported.'
        )

    page_count = len(reader.pages)
    if page_count == 0:
        raise DocumentExtractionError('The PDF document contains zero pages.')

    page_sections = []
    for page_number, page in enumerate(reader.pages, start=1):
        try:
            page_text = (page.extract_text() or '').strip()
        except Exception as exc:
            raise DocumentExtractionError(
                f'Failed to extract text from PDF page {page_number}: {exc}'
            ) from exc

        if page_text:
            page_sections.append(f'--- Page {page_number} ---\n{page_text}')

    if not page_sections:
        raise DocumentExtractionError(
            'No extractable text found in the PDF. Scanned or image-only PDFs are not supported.'
        )

    return ExtractionResult(
        text='\n\n'.join(page_sections),
        page_count=page_count,
    )


def extract_txt_text(file_stream) -> ExtractionResult:
    """Extract text from a TXT stream with UTF-8 handling and safe encoding fallback."""
    raw_bytes = file_stream.read()
    if not raw_bytes or not raw_bytes.strip():
        raise DocumentExtractionError('The TXT document is empty and contains no text.')

    decoded_text = None
    for encoding in ('utf-8-sig', 'cp1252'):
        try:
            decoded_text = raw_bytes.decode(encoding)
            break
        except UnicodeDecodeError:
            continue

    if decoded_text is None:
        raise DocumentExtractionError(
            'Unable to decode TXT file. Please upload a valid UTF-8 text file.'
        )

    cleaned_text = decoded_text.strip()
    if not cleaned_text:
        raise DocumentExtractionError('The TXT document contains only whitespace.')

    return ExtractionResult(text=cleaned_text, page_count=None)


def extract_document_text(document: Document) -> ExtractionResult:
    """Open a Document file via Django storage and extract text according to file_type."""
    if not document.file or not document.file.name:
        raise DocumentExtractionError('No file is attached to this document.')

    with document.file.open('rb') as file_stream:
        if document.file_type == Document.FileType.PDF:
            return extract_pdf_text(file_stream)
        if document.file_type == Document.FileType.TXT:
            return extract_txt_text(file_stream)

    raise DocumentExtractionError(
        f'Unsupported document file type: "{document.file_type}".'
    )


def process_document(document: Document) -> Document:
    """Run the document extraction workflow and update status/results safely."""
    document.status = Document.Status.PROCESSING
    document.error_message = ''
    document.save(update_fields=['status', 'error_message', 'updated_at'])

    try:
        result = extract_document_text(document)
    except DocumentExtractionError as exc:
        document.status = Document.Status.FAILED
        document.error_message = str(exc)
        document.save(update_fields=['status', 'error_message', 'updated_at'])
        return document
    except Exception as exc:
        document.status = Document.Status.FAILED
        document.error_message = f'Unexpected extraction failure: {exc}'
        document.save(update_fields=['status', 'error_message', 'updated_at'])
        return document

    document.extracted_text = result.text
    document.page_count = result.page_count
    document.status = Document.Status.COMPLETED
    document.error_message = ''
    document.save(
        update_fields=[
            'extracted_text',
            'page_count',
            'status',
            'error_message',
            'updated_at',
        ]
    )
    return document
