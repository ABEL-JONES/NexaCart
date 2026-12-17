import hashlib
import math
import shutil
import tempfile
from decimal import Decimal
from unittest.mock import call, patch

from django.contrib.auth.models import User
from django.core.files.storage import FileSystemStorage
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase, override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from products.models import Category, Product
from services import embedding_service
from services.chroma_service import (
    VectorStoreError,
    build_chunk_id,
    delete_document_chunks,
    get_or_create_collection,
    query_similar_chunks,
    reset_chroma_client_cache,
    upsert_document_chunks,
)
from services.chunking_service import chunk_document_text
from services.embedding_service import EmbeddingError, generate_embeddings
from services.indexing_service import IndexingError, index_document

from .models import Document

EMBEDDING_DIM = 384


def deterministic_fake_embedder(texts):
    """Generate deterministic 384-d unit vectors without downloading a model."""
    vectors = []
    for text in texts:
        raw = [0.0] * EMBEDDING_DIM
        for word in text.lower().split():
            digest = hashlib.sha256(word.encode('utf-8')).digest()
            idx = int.from_bytes(digest[:2], 'big') % EMBEDDING_DIM
            sign = 1.0 if digest[2] % 2 == 0 else -1.0
            raw[idx] += sign
        norm = math.sqrt(sum(v * v for v in raw)) or 1.0
        vectors.append([v / norm for v in raw])
    return vectors


class FakeSentenceTransformer:
    """In-memory stand-in for SentenceTransformer used in unit tests."""

    def __init__(self, model_name):
        self.model_name = model_name

    def encode(self, texts, batch_size=32, normalize_embeddings=True, show_progress_bar=False):
        return deterministic_fake_embedder(texts)


class ChunkingServiceTests(SimpleTestCase):
    """Tests for services.chunking_service.chunk_document_text."""

    def test_short_document_returns_single_chunk(self):
        text = 'This laptop includes a 1-year onsite warranty and USB-C fast charging.'
        chunks = chunk_document_text(text, document_id=1, product_id=10)

        self.assertEqual(len(chunks), 1)
        self.assertEqual(chunks[0]['chunk_text'], text)
        self.assertEqual(chunks[0]['chunk_index'], 0)
        self.assertIsNone(chunks[0]['page_number'])
        self.assertEqual(chunks[0]['document_id'], 1)
        self.assertEqual(chunks[0]['product_id'], 10)

    def test_long_document_chunks_and_overlap(self):
        words = [f'word{i}' for i in range(1100)]
        long_text = ' '.join(words)

        chunks = chunk_document_text(
            long_text,
            document_id=2,
            product_id=20,
            target_words=500,
            overlap_words=80,
        )

        self.assertEqual(len(chunks), 3)
        chunk0_words = chunks[0]['chunk_text'].split()
        chunk1_words = chunks[1]['chunk_text'].split()
        chunk2_words = chunks[2]['chunk_text'].split()

        self.assertEqual(len(chunk0_words), 500)
        self.assertEqual(len(chunk1_words), 500)
        self.assertEqual(len(chunk2_words), 260)
        # Verify 80-word overlap between consecutive chunks without splitting words
        self.assertEqual(chunk0_words[-80:], chunk1_words[:80])
        self.assertEqual(chunk1_words[-80:], chunk2_words[:80])
        self.assertEqual([c['chunk_index'] for c in chunks], [0, 1, 2])

    def test_pdf_page_boundary_preservation_and_no_marker_only_chunks(self):
        extracted_pdf_text = (
            '--- Page 1 ---\n'
            'Processor: Intel Core i7 with 16GB RAM.\n\n'
            '--- Page 2 ---\n'
            '   \n\n'
            '--- Page 3 ---\n'
            'Battery life up to 12 hours on a single charge.'
        )
        chunks = chunk_document_text(extracted_pdf_text, document_id=3, product_id=30)

        self.assertEqual(len(chunks), 2)
        self.assertEqual(chunks[0]['page_number'], 1)
        self.assertIn('Intel Core i7', chunks[0]['chunk_text'])
        self.assertNotIn('--- Page 1 ---', chunks[0]['chunk_text'])

        self.assertEqual(chunks[1]['page_number'], 3)
        self.assertIn('Battery life', chunks[1]['chunk_text'])
        self.assertEqual(chunks[1]['chunk_index'], 1)

    def test_empty_or_whitespace_document_returns_empty_list(self):
        self.assertEqual(chunk_document_text('', document_id=1, product_id=1), [])
        self.assertEqual(chunk_document_text('   \n\t  ', document_id=1, product_id=1), [])
        self.assertEqual(
            chunk_document_text('--- Page 1 ---\n   \n--- Page 2 ---', document_id=1, product_id=1),
            [],
        )


class EmbeddingServiceTests(SimpleTestCase):
    """Tests for services.embedding_service using a deterministic mock model."""

    def setUp(self):
        embedding_service._cached_model = None
        embedding_service._cached_model_name = None

    def tearDown(self):
        embedding_service._cached_model = None
        embedding_service._cached_model_name = None

    def test_embedding_dimensions_batch_consistency_and_empty_input(self):
        fake_model = FakeSentenceTransformer('sentence-transformers/all-MiniLM-L6-v2')

        self.assertEqual(generate_embeddings([], model=fake_model), [])

        with self.assertRaises(EmbeddingError):
            generate_embeddings(['   '], model=fake_model)

        vectors = generate_embeddings(
            ['Battery warranty terms', 'USB-C charging guide'],
            model=fake_model,
        )
        self.assertEqual(len(vectors), 2)
        self.assertEqual(len(vectors[0]), EMBEDDING_DIM)
        self.assertEqual(len(vectors[1]), EMBEDDING_DIM)
        self.assertTrue(all(isinstance(val, float) for val in vectors[0]))

        repeat = generate_embeddings(['Battery warranty terms'], model=fake_model)
        self.assertEqual(vectors[0], repeat[0])

    def test_model_is_loaded_once_and_cached(self):
        with patch(
            'sentence_transformers.SentenceTransformer',
            side_effect=lambda name, **kwargs: FakeSentenceTransformer(name),
        ) as mock_cls:
            model_a = embedding_service.get_embedding_model()
            model_b = embedding_service.get_embedding_model()
            self.assertIs(model_a, model_b)
            mock_cls.assert_called_once_with(
                'sentence-transformers/all-MiniLM-L6-v2',
                local_files_only=True,
            )

    def test_model_falls_back_to_download_when_not_cached(self):
        fake_model = FakeSentenceTransformer('sentence-transformers/all-MiniLM-L6-v2')

        def fake_loader(name, **kwargs):
            if kwargs.get('local_files_only'):
                raise OSError('Model not present in local cache')
            return fake_model

        with patch('sentence_transformers.SentenceTransformer', side_effect=fake_loader) as mock_cls:
            loaded = embedding_service.get_embedding_model()
            cached = embedding_service.get_embedding_model()

            self.assertIs(loaded, fake_model)
            self.assertIs(cached, fake_model)
            self.assertEqual(
                mock_cls.call_args_list,
                [
                    call('sentence-transformers/all-MiniLM-L6-v2', local_files_only=True),
                    call('sentence-transformers/all-MiniLM-L6-v2'),
                ],
            )

    def test_model_raises_embedding_error_when_cache_and_fallback_fail(self):
        with patch(
            'sentence_transformers.SentenceTransformer',
            side_effect=RuntimeError('Download unavailable'),
        ) as mock_cls:
            with self.assertRaises(EmbeddingError) as ctx:
                embedding_service.get_embedding_model()

        self.assertIn('Failed to load local embedding model', str(ctx.exception))
        self.assertEqual(mock_cls.call_count, 2)


class ChromaServiceTests(SimpleTestCase):
    """Tests for persistent ChromaDB storage, search, filtering, and cleanup."""

    def setUp(self):
        reset_chroma_client_cache()
        self.temp_dir = tempfile.mkdtemp()

    def tearDown(self):
        try:
            client = reset_chroma_client_cache()
            del client
        finally:
            shutil.rmtree(self.temp_dir, ignore_errors=True)

    def test_collection_upsert_search_filters_delete_and_persistence(self):
        collection = get_or_create_collection(persist_directory=self.temp_dir)
        self.assertEqual(collection.name, 'nexacart_product_knowledge')

        chunks_doc1 = [
            {
                'chunk_text': 'HP laptop features a 65W USB-C charger and fast charging.',
                'chunk_index': 0,
                'page_number': 1,
                'document_id': 101,
                'product_id': 1,
            },
            {
                'chunk_text': 'Includes 2-year onsite hardware warranty coverage.',
                'chunk_index': 1,
                'page_number': None,  # Verify null page_number is omitted cleanly
                'document_id': 101,
                'product_id': 1,
            },
        ]
        chunks_doc2 = [
            {
                'chunk_text': 'Sony headphones offer 30 hours of wireless battery playback.',
                'chunk_index': 0,
                'page_number': 2,
                'document_id': 202,
                'product_id': 2,
            },
        ]

        upsert_document_chunks(
            chunks=chunks_doc1,
            embeddings=deterministic_fake_embedder([c['chunk_text'] for c in chunks_doc1]),
            document_title='HP User Guide',
            product_name='HP Pavilion 15',
            persist_directory=self.temp_dir,
        )
        upsert_document_chunks(
            chunks=chunks_doc2,
            embeddings=deterministic_fake_embedder([c['chunk_text'] for c in chunks_doc2]),
            document_title='Sony Manual',
            product_name='Sony WH-1000XM5',
            persist_directory=self.temp_dir,
        )
        self.assertEqual(collection.count(), 3)
        self.assertEqual(build_chunk_id(101, 0), 'document_101_chunk_0')

        # Re-upserting the same chunks does not create duplicates
        upsert_document_chunks(
            chunks=chunks_doc1,
            embeddings=deterministic_fake_embedder([c['chunk_text'] for c in chunks_doc1]),
            document_title='HP User Guide',
            product_name='HP Pavilion 15',
            persist_directory=self.temp_dir,
        )
        self.assertEqual(collection.count(), 3)

        # Product filter
        q_vec = deterministic_fake_embedder(['wireless battery playback'])[0]
        prod1_results = query_similar_chunks(
            query_embedding=q_vec,
            top_k=5,
            product_id=1,
            persist_directory=self.temp_dir,
        )
        self.assertTrue(all(r['product_id'] == 1 for r in prod1_results))

        # Document filter
        doc2_results = query_similar_chunks(
            query_embedding=q_vec,
            top_k=5,
            document_id=202,
            persist_directory=self.temp_dir,
        )
        self.assertEqual(len(doc2_results), 1)
        self.assertEqual(doc2_results[0]['document_id'], 202)
        self.assertEqual(doc2_results[0]['page_number'], 2)

        # Persistence across fresh PersistentClient restart
        reset_chroma_client_cache()
        reloaded_collection = get_or_create_collection(persist_directory=self.temp_dir)
        self.assertEqual(reloaded_collection.count(), 3)

        # Delete document chunks
        delete_document_chunks(document_id=101, persist_directory=self.temp_dir)
        self.assertEqual(reloaded_collection.count(), 1)


class IndexingServiceTests(APITestCase):
    """Tests for MySQL <-> ChromaDB document indexing, reindexing, and cleanup."""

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
        reset_chroma_client_cache()
        cls._file_field.storage = cls._original_storage
        cls._vector_override.disable()
        shutil.rmtree(cls._temp_private_dir, ignore_errors=True)
        shutil.rmtree(cls._temp_vector_dir, ignore_errors=True)
        super().tearDownClass()

    def setUp(self):
        reset_chroma_client_cache()
        collection = get_or_create_collection()
        existing_ids = collection.get(include=[]).get('ids') or []
        if existing_ids:
            collection.delete(ids=existing_ids)
        self.category = Category.objects.create(name='Audio')
        self.product = Product.objects.create(
            name='Studio Headphones Pro',
            description='Noise-canceling wireless headphones',
            category=self.category,
            brand='SoundMax',
            price=Decimal('19999.00'),
            stock_quantity=15,
        )

    def _create_completed_doc(self, title='User Manual', text='--- Page 1 ---\nSupports Bluetooth 5.3 and USB-C audio.'):
        return Document.objects.create(
            product=self.product,
            title=title,
            file=SimpleUploadedFile('manual.txt', text.encode('utf-8'), content_type='text/plain'),
            file_type=Document.FileType.PDF,
            extracted_text=text,
            page_count=1,
            status=Document.Status.COMPLETED,
        )

    def test_successful_indexing_and_reindexing_without_duplicates(self):
        doc = self._create_completed_doc()
        indexed_doc = index_document(doc.id, embedder=deterministic_fake_embedder)

        self.assertEqual(indexed_doc.indexing_status, Document.IndexingStatus.INDEXED)
        self.assertIsNotNone(indexed_doc.indexed_at)
        self.assertEqual(indexed_doc.indexing_error, '')

        collection = get_or_create_collection()
        self.assertEqual(collection.count(), 1)

        # Reindex updates cleanly without duplicates
        indexed_doc.extracted_text = '--- Page 1 ---\nUpdated Bluetooth 5.4 specifications.'
        indexed_doc.save(update_fields=['extracted_text'])
        index_document(doc.id, embedder=deterministic_fake_embedder)
        self.assertEqual(collection.count(), 1)

    def test_failed_indexing_preserves_extraction_status_and_text(self):
        doc = self._create_completed_doc()

        def failing_embedder(texts):
            raise EmbeddingError('Simulated embedding model failure')

        with self.assertRaises(IndexingError):
            index_document(doc.id, embedder=failing_embedder)

        doc.refresh_from_db()
        self.assertEqual(doc.indexing_status, Document.IndexingStatus.FAILED)
        self.assertIn('Simulated embedding model failure', doc.indexing_error)
        self.assertEqual(doc.status, Document.Status.COMPLETED)
        self.assertEqual(doc.error_message, '')
        self.assertIn('Bluetooth 5.3', doc.extracted_text)

    def test_failed_reindex_preserves_existing_working_chunks(self):
        doc = self._create_completed_doc(
            text='--- Page 1 ---\nSupports Bluetooth 5.3.\n\n--- Page 2 ---\n1-year warranty.'
        )
        index_document(doc.id, embedder=deterministic_fake_embedder)
        collection = get_or_create_collection()
        self.assertEqual(collection.count(), 2)

        with patch(
            'services.chroma_service.upsert_document_chunks',
            side_effect=VectorStoreError('Simulated Chroma upsert failure'),
        ):
            with self.assertRaises(IndexingError):
                index_document(doc.id, embedder=deterministic_fake_embedder)

        doc.refresh_from_db()
        self.assertEqual(doc.indexing_status, Document.IndexingStatus.FAILED)
        self.assertIn('Simulated Chroma upsert failure', doc.indexing_error)
        # Existing working chunks in ChromaDB were NOT lost on failed reindex
        self.assertEqual(collection.count(), 2)

    def test_reindex_with_fewer_chunks_prunes_stale_chunks(self):
        doc = self._create_completed_doc(
            text='--- Page 1 ---\nPage one content.\n\n--- Page 2 ---\nPage two content.'
        )
        index_document(doc.id, embedder=deterministic_fake_embedder)
        collection = get_or_create_collection()
        self.assertEqual(collection.count(), 2)

        doc.extracted_text = '--- Page 1 ---\nSingle page updated content.'
        doc.save(update_fields=['extracted_text'])
        index_document(doc.id, embedder=deterministic_fake_embedder)
        self.assertEqual(collection.count(), 1)
        stored_ids = collection.get(where={'document_id': doc.id}, include=[])['ids']
        self.assertEqual(stored_ids, [f'document_{doc.id}_chunk_0'])

    def test_incomplete_document_rejected_for_indexing(self):
        pending_doc = Document.objects.create(
            product=self.product,
            title='Pending Doc',
            file=SimpleUploadedFile('p.txt', b'pending content', content_type='text/plain'),
            status=Document.Status.PENDING,
        )

        with self.assertRaises(IndexingError):
            index_document(pending_doc.id, embedder=deterministic_fake_embedder)

        pending_doc.refresh_from_db()
        self.assertEqual(pending_doc.indexing_status, Document.IndexingStatus.FAILED)
        self.assertIn('PENDING', pending_doc.indexing_error)

    def test_deleting_document_and_product_removes_chromadb_chunks(self):
        doc1 = self._create_completed_doc(title='Doc 1', text='Supports fast charging.')
        doc2 = self._create_completed_doc(title='Doc 2', text='Includes carrying case.')

        index_document(doc1.id, embedder=deterministic_fake_embedder)
        index_document(doc2.id, embedder=deterministic_fake_embedder)
        collection = get_or_create_collection()
        self.assertEqual(collection.count(), 2)

        doc1.delete()
        self.assertEqual(collection.count(), 1)

        self.product.delete()
        self.assertEqual(collection.count(), 0)


class KnowledgeIndexingAPITests(APITestCase):
    """API tests for document indexing, status inspection, and semantic search."""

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
        reset_chroma_client_cache()
        cls._file_field.storage = cls._original_storage
        cls._vector_override.disable()
        shutil.rmtree(cls._temp_private_dir, ignore_errors=True)
        shutil.rmtree(cls._temp_vector_dir, ignore_errors=True)
        super().tearDownClass()

    def setUp(self):
        reset_chroma_client_cache()
        collection = get_or_create_collection()
        existing_ids = collection.get(include=[]).get('ids') or []
        if existing_ids:
            collection.delete(ids=existing_ids)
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
        self.product_a = Product.objects.create(
            name='HP ProBook 450',
            description='Business notebook',
            category=self.category,
            brand='HP',
            price=Decimal('75000.00'),
            stock_quantity=8,
        )
        self.product_b = Product.objects.create(
            name='Dell XPS 13',
            description='Ultrabook',
            category=self.category,
            brand='Dell',
            price=Decimal('120000.00'),
            stock_quantity=5,
        )
        self.doc_a = Document.objects.create(
            product=self.product_a,
            title='ProBook Warranty Guide',
            file=SimpleUploadedFile('probook.txt', b'Three year battery warranty.', content_type='text/plain'),
            file_type=Document.FileType.TXT,
            extracted_text='HP ProBook 450 includes a three year battery warranty and spill-resistant keyboard.',
            status=Document.Status.COMPLETED,
        )
        self.doc_b = Document.objects.create(
            product=self.product_b,
            title='XPS Setup Manual',
            file=SimpleUploadedFile('xps.txt', b'Thunderbolt docking support.', content_type='text/plain'),
            file_type=Document.FileType.TXT,
            extracted_text='Dell XPS 13 supports dual 4K displays over Thunderbolt 4.',
            status=Document.Status.COMPLETED,
        )

        self.index_url = reverse('documents:document-index', args=[self.doc_a.id])
        self.reindex_url = reverse('documents:document-reindex', args=[self.doc_a.id])
        self.status_url = reverse('documents:document-index-status', args=[self.doc_a.id])
        self.search_url = reverse('documents:knowledge-search')

    def test_anonymous_and_customer_denied_indexing_and_search(self):
        self.assertEqual(self.client.post(self.index_url).status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.post(self.reindex_url).status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.get(self.status_url).status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(
            self.client.post(self.search_url, {'query': 'battery warranty'}, format='json').status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

        self.client.force_authenticate(user=self.customer_user)
        self.assertEqual(self.client.post(self.index_url).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.post(self.reindex_url).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get(self.status_url).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            self.client.post(self.search_url, {'query': 'battery warranty'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )

    @patch('services.indexing_service.generate_embeddings', side_effect=deterministic_fake_embedder)
    def test_staff_can_index_reindex_check_status_and_search(self, _mock_embed):
        self.client.force_authenticate(user=self.staff_user)

        index_res = self.client.post(self.index_url)
        self.assertEqual(index_res.status_code, status.HTTP_200_OK)
        self.assertEqual(index_res.data['indexing_status'], Document.IndexingStatus.INDEXED)
        self.assertIsNotNone(index_res.data['indexed_at'])

        # Index second document too
        index_b_url = reverse('documents:document-index', args=[self.doc_b.id])
        self.assertEqual(self.client.post(index_b_url).status_code, status.HTTP_200_OK)

        # Reindex first document without duplicates
        reindex_res = self.client.post(self.reindex_url)
        self.assertEqual(reindex_res.status_code, status.HTTP_200_OK)
        self.assertEqual(get_or_create_collection().count(), 2)

        status_res = self.client.get(self.status_url)
        self.assertEqual(status_res.status_code, status.HTTP_200_OK)
        self.assertEqual(status_res.data['indexing_status'], Document.IndexingStatus.INDEXED)

        # Search filtered by product_a
        search_res = self.client.post(
            self.search_url,
            {'query': 'battery warranty', 'product_id': self.product_a.id},
            format='json',
        )
        self.assertEqual(search_res.status_code, status.HTTP_200_OK)
        self.assertEqual(search_res.data['count'], 1)
        hit = search_res.data['results'][0]
        self.assertEqual(hit['document_id'], self.doc_a.id)
        self.assertEqual(hit['document_title'], 'ProBook Warranty Guide')
        self.assertEqual(hit['product_id'], self.product_a.id)
        self.assertEqual(hit['product_name'], 'HP ProBook 450')
        self.assertIn('distance', hit)
        self.assertIn('similarity_score', hit)
        self.assertNotIn('embedding', hit)

    def test_invalid_search_inputs_return_bad_request(self):
        self.client.force_authenticate(user=self.staff_user)

        blank_res = self.client.post(self.search_url, {'query': '   '}, format='json')
        self.assertEqual(blank_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('query', blank_res.data)

        bad_prod_res = self.client.post(
            self.search_url,
            {'query': 'warranty', 'product_id': 999999},
            format='json',
        )
        self.assertEqual(bad_prod_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('product_id', bad_prod_res.data)
