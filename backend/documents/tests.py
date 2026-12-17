import io
import shutil
import tempfile
from decimal import Decimal

from django.contrib.auth.models import User
from django.core.files.storage import FileSystemStorage
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from pypdf import PdfWriter
from rest_framework import status
from rest_framework.test import APITestCase

from products.models import Category, Product
from services.document_service import extract_txt_text

from .models import MAX_DOCUMENT_SIZE_BYTES, Document


def build_sample_pdf(pages):
    """Build a valid multi-page PDF with extractable Helvetica text."""
    objs = [
        '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
        None,
        '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    ]
    page_refs = []
    obj_num = 4
    for text in pages:
        content_num = obj_num + 1
        escaped = text.replace('\\', '\\\\').replace('(', '\\(').replace(')', '\\)')
        stream = f'BT /F1 12 Tf 72 720 Td ({escaped}) Tj ET'.encode('latin-1')
        objs.append(
            f'{obj_num} 0 obj\n'
            f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] '
            f'/Resources << /Font << /F1 3 0 R >> >> /Contents {content_num} 0 R >>\n'
            f'endobj\n'
        )
        objs.append(
            f'{content_num} 0 obj\n<< /Length {len(stream)} >>\nstream\n'.encode('latin-1')
            + stream
            + b'\nendstream\nendobj\n'
        )
        page_refs.append(f'{obj_num} 0 R')
        obj_num += 2

    kids = ' '.join(page_refs)
    objs[1] = (
        f'2 0 obj\n<< /Type /Pages /Kids [{kids}] /Count {len(pages)} >>\nendobj\n'
    )

    out = bytearray(b'%PDF-1.4\n')
    offsets = [0]
    for obj in objs:
        offsets.append(len(out))
        out.extend(obj.encode('latin-1') if isinstance(obj, str) else obj)

    xref_pos = len(out)
    out.extend(f'xref\n0 {len(offsets)}\n0000000000 65535 f \n'.encode('latin-1'))
    for off in offsets[1:]:
        out.extend(f'{off:010d} 00000 n \n'.encode('latin-1'))
    out.extend(
        f'trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n'.encode(
            'latin-1'
        )
    )
    return bytes(out)


def build_blank_pdf():
    """Build a valid PDF with a single blank page (simulates scanned/empty PDF)."""
    writer = PdfWriter()
    writer.add_blank_page(width=612, height=792)
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


class DocumentManagementTests(APITestCase):
    """Tests for Product Document upload, validation, extraction, and permissions."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls._temp_private_dir = tempfile.mkdtemp()
        cls._temp_vector_dir = tempfile.mkdtemp()
        cls._vector_override = override_settings(VECTOR_STORE_DIR=cls._temp_vector_dir)
        cls._vector_override.enable()
        cls._file_field = Document._meta.get_field('file')
        cls._original_storage = cls._file_field.storage
        cls._file_field.storage = FileSystemStorage(location=cls._temp_private_dir)

    @classmethod
    def tearDownClass(cls):
        cls._file_field.storage = cls._original_storage
        cls._vector_override.disable()
        shutil.rmtree(cls._temp_private_dir, ignore_errors=True)
        shutil.rmtree(cls._temp_vector_dir, ignore_errors=True)
        super().tearDownClass()

    def setUp(self):
        self.documents_url = reverse('documents:document-list')

        self.staff_user = User.objects.create_user(
            username='staffadmin',
            email='staff@example.com',
            password='StaffPassword!123',
            is_staff=True,
        )
        self.customer_user = User.objects.create_user(
            username='customer',
            email='customer@example.com',
            password='CustomerPassword!123',
        )

        self.category = Category.objects.create(name='Laptops')
        self.product = Product.objects.create(
            name='HP EliteBook 840',
            description='Business laptop',
            category=self.category,
            brand='HP',
            price=Decimal('95000.00'),
            stock_quantity=10,
        )
        self.product_docs_url = reverse(
            'documents:product-documents', args=[self.product.id]
        )

    def _authenticate(self, user):
        self.client.force_authenticate(user=user)

    def test_document_model_creation_and_safe_path(self):
        txt_file = SimpleUploadedFile(
            '../../unsafe/manual.txt',
            b'Product quick start guide.',
            content_type='text/plain',
        )
        doc = Document.objects.create(
            product=self.product,
            title='Quick Start',
            file=txt_file,
            uploaded_by=self.staff_user,
        )

        self.assertEqual(doc.status, Document.Status.PENDING)
        self.assertEqual(doc.file_type, Document.FileType.TXT)
        self.assertTrue(doc.file.name.startswith(f'documents/product_{self.product.id}/'))
        self.assertNotIn('..', doc.file.name)

    def test_successful_pdf_upload_and_extraction_preserves_pages(self):
        self._authenticate(self.staff_user)
        pdf_bytes = build_sample_pdf(
            ['Warranty covers hardware defects for 2 years.', 'Battery safety instructions.']
        )
        pdf_file = SimpleUploadedFile(
            'elitebook_manual.pdf',
            pdf_bytes,
            content_type='application/pdf',
        )

        response = self.client.post(
            self.documents_url,
            {
                'product': self.product.id,
                'title': 'EliteBook User Manual',
                'description': 'Official manual PDF',
                'file': pdf_file,
            },
            format='multipart',
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['status'], Document.Status.COMPLETED)
        self.assertEqual(response.data['file_type'], Document.FileType.PDF)
        self.assertEqual(response.data['page_count'], 2)
        self.assertEqual(response.data['error_message'], '')
        self.assertNotIn('file', response.data)
        self.assertNotIn('extracted_text', response.data)

        doc = Document.objects.get(id=response.data['id'])
        self.assertIn('--- Page 1 ---', doc.extracted_text)
        self.assertIn('Warranty covers hardware defects for 2 years.', doc.extracted_text)
        self.assertIn('--- Page 2 ---', doc.extracted_text)
        self.assertIn('Battery safety instructions.', doc.extracted_text)

    def test_successful_txt_upload_and_extraction(self):
        self._authenticate(self.staff_user)
        txt_file = SimpleUploadedFile(
            'specs_notes.txt',
            'Supports Thunderbolt 4 and Wi-Fi 6E.'.encode('utf-8'),
            content_type='text/plain',
        )

        response = self.client.post(
            self.documents_url,
            {
                'product': self.product.id,
                'title': 'Connectivity Notes',
                'file': txt_file,
            },
            format='multipart',
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['status'], Document.Status.COMPLETED)
        self.assertEqual(response.data['file_type'], Document.FileType.TXT)
        self.assertIsNone(response.data['page_count'])

        doc = Document.objects.get(id=response.data['id'])
        self.assertEqual(doc.extracted_text, 'Supports Thunderbolt 4 and Wi-Fi 6E.')

    def test_txt_extraction_cp1252_fallback(self):
        cp1252_stream = io.BytesIO(b'Price: \x93Special\x94 Edition')
        result = extract_txt_text(cp1252_stream)
        self.assertIn('Special', result.text)
        self.assertIsNone(result.page_count)

    def test_unsupported_and_spoofed_files_rejected(self):
        self._authenticate(self.staff_user)

        exe_file = SimpleUploadedFile(
            'installer.exe', b'MZ\x90\x00', content_type='application/octet-stream'
        )
        exe_res = self.client.post(
            self.documents_url,
            {'product': self.product.id, 'title': 'Bad Exe', 'file': exe_file},
            format='multipart',
        )
        self.assertEqual(exe_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('file', exe_res.data)

        spoofed_pdf = SimpleUploadedFile(
            'fake.pdf', b'Plain text masquerading as PDF', content_type='application/pdf'
        )
        spoof_res = self.client.post(
            self.documents_url,
            {'product': self.product.id, 'title': 'Fake PDF', 'file': spoofed_pdf},
            format='multipart',
        )
        self.assertEqual(spoof_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('file', spoof_res.data)

    def test_oversized_file_rejected(self):
        self._authenticate(self.staff_user)
        oversized_file = SimpleUploadedFile(
            'huge.txt',
            b'A' * (MAX_DOCUMENT_SIZE_BYTES + 1),
            content_type='text/plain',
        )

        response = self.client.post(
            self.documents_url,
            {'product': self.product.id, 'title': 'Too Big', 'file': oversized_file},
            format='multipart',
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('file', response.data)

    def test_empty_documents_marked_failed_with_clear_error(self):
        self._authenticate(self.staff_user)

        empty_txt = SimpleUploadedFile(
            'empty.txt', b'   \n\t  ', content_type='text/plain'
        )
        txt_res = self.client.post(
            self.documents_url,
            {'product': self.product.id, 'title': 'Empty TXT', 'file': empty_txt},
            format='multipart',
        )
        self.assertEqual(txt_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(txt_res.data['status'], Document.Status.FAILED)
        self.assertIn('empty', txt_res.data['error_message'].lower())

        blank_pdf = SimpleUploadedFile(
            'scanned.pdf', build_blank_pdf(), content_type='application/pdf'
        )
        pdf_res = self.client.post(
            self.documents_url,
            {'product': self.product.id, 'title': 'Scanned PDF', 'file': blank_pdf},
            format='multipart',
        )
        self.assertEqual(pdf_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(pdf_res.data['status'], Document.Status.FAILED)
        self.assertIn('no extractable text', pdf_res.data['error_message'].lower())

    def test_corrupt_pdf_extraction_failure_sets_failed_status(self):
        self._authenticate(self.staff_user)
        corrupt_pdf = SimpleUploadedFile(
            'corrupt.pdf',
            b'%PDF-1.4\n%%corrupted-binary-payload-without-xref',
            content_type='application/pdf',
        )

        response = self.client.post(
            self.documents_url,
            {'product': self.product.id, 'title': 'Corrupt PDF', 'file': corrupt_pdf},
            format='multipart',
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['status'], Document.Status.FAILED)
        self.assertTrue(len(response.data['error_message']) > 0)

    def test_anonymous_and_customer_cannot_access_document_endpoints(self):
        txt_file = SimpleUploadedFile(
            'guide.txt', b'Restricted guide content', content_type='text/plain'
        )
        doc = Document.objects.create(
            product=self.product,
            title='Restricted Guide',
            file=txt_file,
            uploaded_by=self.staff_user,
        )
        detail_url = reverse('documents:document-detail', args=[doc.id])

        # Anonymous requests -> 401
        self.assertEqual(self.client.get(self.documents_url).status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.get(detail_url).status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.get(self.product_docs_url).status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.delete(detail_url).status_code, status.HTTP_401_UNAUTHORIZED)

        # Ordinary customer requests -> 403
        self._authenticate(self.customer_user)
        self.assertEqual(self.client.get(self.documents_url).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get(detail_url).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get(self.product_docs_url).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.delete(detail_url).status_code, status.HTTP_403_FORBIDDEN)

        upload_attempt = self.client.post(
            self.documents_url,
            {
                'product': self.product.id,
                'title': 'Blocked Upload',
                'file': SimpleUploadedFile('b.txt', b'abc', content_type='text/plain'),
            },
            format='multipart',
        )
        self.assertEqual(upload_attempt.status_code, status.HTTP_403_FORBIDDEN)

    def test_staff_list_retrieve_product_filter_and_delete_cleans_file(self):
        self._authenticate(self.staff_user)
        txt_file = SimpleUploadedFile(
            'warranty.txt', b'2-year onsite warranty included.', content_type='text/plain'
        )
        create_res = self.client.post(
            self.documents_url,
            {'product': self.product.id, 'title': 'Warranty Terms', 'file': txt_file},
            format='multipart',
        )
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        doc_id = create_res.data['id']
        doc = Document.objects.get(id=doc_id)
        stored_name = doc.file.name
        self.assertTrue(doc.file.storage.exists(stored_name))

        list_res = self.client.get(self.documents_url)
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(list_res.data), 1)
        self.assertEqual(list_res.data[0]['title'], 'Warranty Terms')

        prod_res = self.client.get(self.product_docs_url)
        self.assertEqual(prod_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(prod_res.data), 1)

        detail_url = reverse('documents:document-detail', args=[doc_id])
        detail_res = self.client.get(detail_url)
        self.assertEqual(detail_res.status_code, status.HTTP_200_OK)
        self.assertEqual(detail_res.data['extracted_text'], '2-year onsite warranty included.')

        del_res = self.client.delete(detail_url)
        self.assertEqual(del_res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Document.objects.filter(id=doc_id).exists())
        self.assertFalse(doc.file.storage.exists(stored_name))
