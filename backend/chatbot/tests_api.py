import shutil
import tempfile
from decimal import Decimal
from unittest.mock import patch

from django.contrib.auth.models import User
from django.core.files.storage import FileSystemStorage
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from documents.models import Document
from products.models import Category, Product
from services.gemini_service import (
    GeminiAuthenticationError,
    GeminiConfigurationError,
    GeminiNetworkError,
    GeminiRateLimitError,
    GeminiServiceError,
    GeminiTimeoutError,
)
from services.rag_service import RAGRetrievalError, RAGValidationError

from .models import Conversation, Message


class ChatbotAPITests(APITestCase):
    """Integration tests for Conversation Management and Chatbot REST APIs."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls._temp_private_dir = tempfile.mkdtemp()
        cls._file_field = Document._meta.get_field('file')
        cls._original_storage = cls._file_field.storage
        cls._file_field.storage = FileSystemStorage(location=cls._temp_private_dir)

    @classmethod
    def tearDownClass(cls):
        cls._file_field.storage = cls._original_storage
        shutil.rmtree(cls._temp_private_dir, ignore_errors=True)
        super().tearDownClass()

    def setUp(self):
        self.chat_url = reverse('chatbot:chat')
        self.conversations_url = reverse('chatbot:conversation-list')

        self.user_a = User.objects.create_user(
            username='alice',
            email='alice@example.com',
            password='StrongPassword!123',
        )
        self.user_b = User.objects.create_user(
            username='bob',
            email='bob@example.com',
            password='StrongPassword!123',
        )

        self.active_category = Category.objects.create(name='Smartphones')
        self.inactive_category = Category.objects.create(
            name='Discontinued', is_active=False
        )

        self.galaxy = Product.objects.create(
            name='Samsung Galaxy S24',
            description='Flagship compact phone',
            category=self.active_category,
            brand='Samsung',
            price=Decimal('79999.00'),
            stock_quantity=10,
        )
        self.pixel = Product.objects.create(
            name='Google Pixel 9',
            description='Google flagship phone',
            category=self.active_category,
            brand='Google',
            price=Decimal('74999.00'),
            stock_quantity=8,
        )
        self.inactive_product = Product.objects.create(
            name='Old Phone',
            description='Inactive',
            category=self.active_category,
            brand='OldBrand',
            price=Decimal('19999.00'),
            stock_quantity=0,
            is_active=False,
        )
        self.inactive_cat_product = Product.objects.create(
            name='Archived Phone',
            description='Inactive category',
            category=self.inactive_category,
            brand='Archive',
            price=Decimal('14999.00'),
            stock_quantity=1,
            is_active=True,
        )

    def _mock_rag_response(self, answer='The Samsung Galaxy S24 has a 4000 mAh battery.'):
        return {
            'answer': answer,
            'sources': [
                {
                    'product_id': self.galaxy.id,
                    'product_name': 'Samsung Galaxy S24',
                    'document_id': 1,
                    'document_title': 'Samsung Galaxy S24 Specifications',
                    'page_number': 1,
                    'chunk_index': 0,
                }
            ],
            'product_id': self.galaxy.id,
            'has_context': True,
        }

    @patch('chatbot.views.generate_product_answer')
    def test_authenticated_user_creates_conversation_and_persists_sources(self, mock_rag):
        mock_rag.return_value = self._mock_rag_response()
        self.client.force_authenticate(user=self.user_a)

        response = self.client.post(
            self.chat_url,
            {
                'product_id': self.galaxy.id,
                'message': 'What is the battery capacity?',
            },
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data['has_context'])
        self.assertEqual(
            response.data['answer'],
            'The Samsung Galaxy S24 has a 4000 mAh battery.',
        )
        self.assertEqual(len(response.data['sources']), 1)

        conversation = Conversation.objects.get(id=response.data['conversation_id'])
        self.assertEqual(conversation.user, self.user_a)
        self.assertEqual(conversation.product, self.galaxy)
        self.assertEqual(conversation.title, 'What is the battery capacity?')

        messages = list(conversation.messages.all())
        self.assertEqual(len(messages), 2)
        self.assertEqual(messages[0].role, Message.Role.USER)
        self.assertEqual(messages[0].content, 'What is the battery capacity?')
        self.assertEqual(messages[0].sources, [])
        self.assertEqual(messages[1].role, Message.Role.ASSISTANT)
        self.assertEqual(messages[1].sources, response.data['sources'])

    @patch('chatbot.views.generate_product_answer')
    def test_long_first_question_generates_concise_title_without_extra_llm_call(self, mock_rag):
        mock_rag.return_value = self._mock_rag_response('Supports 25W wired charging.')
        self.client.force_authenticate(user=self.user_a)

        long_question = (
            'Can you please tell me in detail whether the Samsung Galaxy S24 '
            'supports fast wired charging and what adapter wattage is included in the box?'
        )
        response = self.client.post(
            self.chat_url,
            {'product_id': self.galaxy.id, 'message': long_question},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        mock_rag.assert_called_once()
        conv = Conversation.objects.get(id=response.data['conversation_id'])
        self.assertLessEqual(len(conv.title), 80)
        self.assertTrue(conv.title.endswith('...'))

    @patch('chatbot.views.generate_product_answer')
    def test_user_can_continue_existing_conversation(self, mock_rag):
        mock_rag.side_effect = [
            self._mock_rag_response('4000 mAh battery.'),
            self._mock_rag_response('IP68 water resistance.'),
        ]
        self.client.force_authenticate(user=self.user_a)

        first_res = self.client.post(
            self.chat_url,
            {'product_id': self.galaxy.id, 'message': 'Battery capacity?'},
            format='json',
        )
        conv_id = first_res.data['conversation_id']

        second_res = self.client.post(
            self.chat_url,
            {'conversation_id': conv_id, 'message': 'What about water resistance?'},
            format='json',
        )

        self.assertEqual(second_res.status_code, status.HTTP_200_OK)
        self.assertEqual(second_res.data['conversation_id'], conv_id)
        conv = Conversation.objects.get(id=conv_id)
        mock_rag.assert_any_call(
            question='What about water resistance?',
            product_id=self.galaxy.id,
            conversation=conv,
            conversation_user=self.user_a,
        )
        self.assertEqual(Message.objects.filter(conversation_id=conv_id).count(), 4)

    @patch('chatbot.views.generate_product_answer')
    def test_user_can_list_retrieve_and_delete_own_conversations(self, mock_rag):
        mock_rag.return_value = self._mock_rag_response()
        self.client.force_authenticate(user=self.user_a)

        res1 = self.client.post(
            self.chat_url,
            {'product_id': self.galaxy.id, 'message': 'First question?'},
            format='json',
        )
        conv1_id = res1.data['conversation_id']

        res2 = self.client.post(
            self.chat_url,
            {'message': 'General question across products?'},
            format='json',
        )
        conv2_id = res2.data['conversation_id']

        # Other user's conversation should not appear in User A's list
        Conversation.objects.create(user=self.user_b, title='Bob private chat')

        list_res = self.client.get(self.conversations_url, {'ordering': 'updated_at'})
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(list_res.data), 2)
        self.assertEqual({c['id'] for c in list_res.data}, {conv1_id, conv2_id})
        self.assertEqual(list_res.data[0]['message_count'], 2)

        detail_url = reverse('chatbot:conversation-detail', args=[conv1_id])
        detail_res = self.client.get(detail_url)
        self.assertEqual(detail_res.status_code, status.HTTP_200_OK)
        self.assertEqual(detail_res.data['id'], conv1_id)
        self.assertEqual(len(detail_res.data['messages']), 2)
        self.assertEqual(detail_res.data['messages'][1]['sources'], self._mock_rag_response()['sources'])

        del_res = self.client.delete(detail_url)
        self.assertEqual(del_res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Conversation.objects.filter(id=conv1_id).exists())
        self.assertFalse(Message.objects.filter(conversation_id=conv1_id).exists())

    def test_anonymous_users_receive_401(self):
        conv = Conversation.objects.create(user=self.user_a, title='Private')
        detail_url = reverse('chatbot:conversation-detail', args=[conv.id])

        self.assertEqual(
            self.client.post(self.chat_url, {'message': 'Hi'}, format='json').status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            self.client.get(self.conversations_url).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            self.client.get(detail_url).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            self.client.delete(detail_url).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

    @patch('chatbot.views.generate_product_answer')
    def test_users_cannot_access_another_users_conversations(self, mock_rag):
        conv_a = Conversation.objects.create(
            user=self.user_a,
            product=self.galaxy,
            title='Alice S24 chat',
        )
        detail_url = reverse('chatbot:conversation-detail', args=[conv_a.id])

        self.client.force_authenticate(user=self.user_b)

        self.assertEqual(self.client.get(detail_url).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.delete(detail_url).status_code, status.HTTP_404_NOT_FOUND)
        chat_res = self.client.post(
            self.chat_url,
            {'conversation_id': conv_a.id, 'message': 'Snooping'},
            format='json',
        )
        self.assertEqual(chat_res.status_code, status.HTTP_404_NOT_FOUND)
        mock_rag.assert_not_called()
        self.assertTrue(Conversation.objects.filter(id=conv_a.id).exists())

    @patch('chatbot.views.generate_product_answer')
    def test_invalid_and_inactive_product_ids_rejected(self, mock_rag):
        self.client.force_authenticate(user=self.user_a)

        for bad_pid in (999999, self.inactive_product.id, self.inactive_cat_product.id):
            res = self.client.post(
                self.chat_url,
                {'product_id': bad_pid, 'message': 'Battery?'},
                format='json',
            )
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertIn('product_id', res.data)

        mock_rag.assert_not_called()

    @patch('chatbot.views.generate_product_answer')
    def test_product_conversation_mismatch_rejected(self, mock_rag):
        product_conv = Conversation.objects.create(
            user=self.user_a, product=self.galaxy, title='Galaxy chat'
        )
        general_conv = Conversation.objects.create(
            user=self.user_a, product=None, title='General chat'
        )
        self.client.force_authenticate(user=self.user_a)

        mismatch_res = self.client.post(
            self.chat_url,
            {
                'conversation_id': product_conv.id,
                'product_id': self.pixel.id,
                'message': 'Pixel battery?',
            },
            format='json',
        )
        self.assertEqual(mismatch_res.status_code, status.HTTP_400_BAD_REQUEST)

        general_mismatch = self.client.post(
            self.chat_url,
            {
                'conversation_id': general_conv.id,
                'product_id': self.galaxy.id,
                'message': 'Galaxy battery?',
            },
            format='json',
        )
        self.assertEqual(general_mismatch.status_code, status.HTTP_400_BAD_REQUEST)
        mock_rag.assert_not_called()
        self.assertEqual(Message.objects.count(), 0)

    @patch('chatbot.views.generate_product_answer')
    def test_rag_errors_handled_safely_without_storing_orphan_messages(self, mock_rag):
        self.client.force_authenticate(user=self.user_a)

        cases = [
            (RAGValidationError('Invalid question.'), status.HTTP_400_BAD_REQUEST),
            (RAGRetrievalError('Chroma down'), status.HTTP_503_SERVICE_UNAVAILABLE),
            (GeminiRateLimitError('HTTP 429 quota exceeded'), status.HTTP_429_TOO_MANY_REQUESTS),
            (GeminiAuthenticationError('Invalid AIzaSecretKey12345'), status.HTTP_503_SERVICE_UNAVAILABLE),
            (GeminiConfigurationError('Missing GEMINI_API_KEY'), status.HTTP_503_SERVICE_UNAVAILABLE),
            (GeminiServiceError('HTTP 503 downstream failure'), status.HTTP_503_SERVICE_UNAVAILABLE),
            (GeminiTimeoutError('Request timed out'), status.HTTP_504_GATEWAY_TIMEOUT),
            (GeminiNetworkError('Connection reset'), status.HTTP_503_SERVICE_UNAVAILABLE),
        ]

        for exc, expected_status in cases:
            mock_rag.side_effect = exc
            res = self.client.post(
                self.chat_url,
                {'product_id': self.galaxy.id, 'message': 'What is the warranty?'},
                format='json',
            )
            self.assertEqual(res.status_code, expected_status)
            self.assertIn('detail', res.data)
            self.assertNotIn('AIzaSecretKey12345', str(res.data))
            self.assertNotIn('Traceback', str(res.data))

        self.assertEqual(Conversation.objects.count(), 0)
        self.assertEqual(Message.objects.count(), 0)

    @patch('services.rag_service.generate_text')
    @patch('services.rag_service.search_knowledge_base')
    def test_chat_api_new_vs_continued_conversation_history_end_to_end(
        self, mock_search, mock_gen
    ):
        from documents.models import Document
        from django.core.files.uploadedfile import SimpleUploadedFile

        doc = Document.objects.create(
            product=self.galaxy,
            title='Samsung Galaxy S24 Specs',
            file=SimpleUploadedFile('s24.txt', b'Battery: 4000 mAh. Charging: 25W wired.', content_type='text/plain'),
            file_type=Document.FileType.TXT,
            extracted_text='Battery: 4000 mAh. Charging: 25W wired.',
            status=Document.Status.COMPLETED,
            indexing_status=Document.IndexingStatus.INDEXED,
        )
        mock_search.return_value = [
            {
                'chunk_text': 'Battery: 4000 mAh. Charging: 25W wired charging.',
                'product_id': self.galaxy.id,
                'product_name': 'Samsung Galaxy S24',
                'document_id': doc.id,
                'document_title': 'Samsung Galaxy S24 Specs',
                'page_number': 1,
                'chunk_index': 0,
                'similarity_score': 0.72,
            }
        ]
        mock_gen.side_effect = [
            'The Samsung Galaxy S24 has a 4000 mAh battery.',
            'It supports 25W wired charging.',
        ]

        self.client.force_authenticate(user=self.user_a)

        # Turn 1: new conversation has no <conversation_history>
        res1 = self.client.post(
            self.chat_url,
            {
                'product_id': self.galaxy.id,
                'message': 'What is the battery capacity of Samsung Galaxy S24?',
            },
            format='json',
        )
        self.assertEqual(res1.status_code, status.HTTP_200_OK)
        self.assertEqual(
            set(res1.data.keys()),
            {'conversation_id', 'answer', 'sources', 'has_context'},
        )
        first_prompt = mock_gen.call_args_list[0].kwargs['prompt']
        self.assertNotIn('<conversation_history>', first_prompt)

        # Turn 2: follow-up receives Turn 1 history, excludes current question from history
        conv_id = res1.data['conversation_id']
        res2 = self.client.post(
            self.chat_url,
            {
                'conversation_id': conv_id,
                'message': 'How fast does it charge?',
            },
            format='json',
        )
        self.assertEqual(res2.status_code, status.HTTP_200_OK)
        self.assertEqual(
            set(res2.data.keys()),
            {'conversation_id', 'answer', 'sources', 'has_context'},
        )
        second_prompt = mock_gen.call_args_list[1].kwargs['prompt']
        self.assertIn('<conversation_history>', second_prompt)
        self.assertIn(
            '[USER]: What is the battery capacity of Samsung Galaxy S24?',
            second_prompt,
        )
        self.assertIn(
            '[ASSISTANT]: The Samsung Galaxy S24 has a 4000 mAh battery.',
            second_prompt,
        )
        self.assertIn('<current_question>\nHow fast does it charge?\n</current_question>', second_prompt)
        history_block = second_prompt.split('<conversation_history>')[1].split('</conversation_history>')[0]
        self.assertNotIn('How fast does it charge?', history_block)
        self.assertEqual(
            mock_search.call_args_list[1].kwargs['query'],
            'Samsung Galaxy S24: How fast does it charge?',
        )

    @patch('services.rag_service.generate_text')
    @patch('services.rag_service.search_knowledge_base')
    def test_chat_api_general_conversation_contextual_retrieval_and_unchanged_question(
        self, mock_search, mock_gen
    ):
        from django.core.files.uploadedfile import SimpleUploadedFile

        doc = Document.objects.create(
            product=self.galaxy,
            title='Samsung Galaxy S24 Specs',
            file=SimpleUploadedFile('s24_gen.txt', b'Battery: 4000 mAh. Charging: 25W wired.', content_type='text/plain'),
            file_type=Document.FileType.TXT,
            extracted_text='Battery: 4000 mAh. Charging: 25W wired.',
            status=Document.Status.COMPLETED,
            indexing_status=Document.IndexingStatus.INDEXED,
        )
        mock_search.return_value = [
            {
                'chunk_text': 'Battery: 4000 mAh. Charging: 25W wired charging.',
                'product_id': self.galaxy.id,
                'product_name': 'Samsung Galaxy S24',
                'document_id': doc.id,
                'document_title': 'Samsung Galaxy S24 Specs',
                'page_number': 1,
                'chunk_index': 0,
                'similarity_score': 0.72,
            }
        ]
        mock_gen.side_effect = [
            'The Samsung Galaxy S24 has a 4000 mAh battery.',
            'It supports 25W wired charging.',
        ]

        self.client.force_authenticate(user=self.user_a)

        res1 = self.client.post(
            self.chat_url,
            {'message': 'What is the battery capacity of Samsung Galaxy S24?'},
            format='json',
        )
        self.assertEqual(res1.status_code, status.HTTP_200_OK)

        res2 = self.client.post(
            self.chat_url,
            {
                'conversation_id': res1.data['conversation_id'],
                'message': 'How long does it take to charge?',
            },
            format='json',
        )
        self.assertEqual(res2.status_code, status.HTTP_200_OK)
        self.assertEqual(
            mock_search.call_args_list[1].kwargs['query'],
            'Samsung Galaxy S24: How long does it take to charge?',
        )
        self.assertIn(
            '<current_question>\nHow long does it take to charge?\n</current_question>',
            mock_gen.call_args_list[1].kwargs['prompt'],
        )
        self.assertEqual(mock_gen.call_count, 2)

    @patch('chatbot.views.generate_product_answer')
    def test_blank_whitespace_missing_and_oversized_messages_rejected(self, mock_rag):
        self.client.force_authenticate(user=self.user_a)

        invalid_payloads = [
            {},
            {'message': ''},
            {'message': '   \n\t  '},
            {'message': 'a' * 2001},
        ]
        for payload in invalid_payloads:
            res = self.client.post(self.chat_url, payload, format='json')
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertIn('message', res.data)

        mock_rag.assert_not_called()
        self.assertEqual(Conversation.objects.count(), 0)
        self.assertEqual(Message.objects.count(), 0)

    @patch('services.rag_service.generate_text')
    @patch('services.rag_service.search_knowledge_base')
    def test_no_context_fallback_response_and_message_persistence(
        self, mock_search, mock_gen
    ):
        from django.core.files.uploadedfile import SimpleUploadedFile

        Document.objects.create(
            product=self.galaxy,
            title='Samsung Galaxy S24 Specs',
            file=SimpleUploadedFile(
                's24_nocontext.txt',
                b'Battery: 4000 mAh.',
                content_type='text/plain',
            ),
            file_type=Document.FileType.TXT,
            extracted_text='Battery: 4000 mAh.',
            status=Document.Status.COMPLETED,
            indexing_status=Document.IndexingStatus.INDEXED,
        )
        mock_search.return_value = []

        self.client.force_authenticate(user=self.user_a)
        res = self.client.post(
            self.chat_url,
            {
                'product_id': self.galaxy.id,
                'message': 'Does it support satellite SOS?',
            },
            format='json',
        )

        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertFalse(res.data['has_context'])
        self.assertEqual(res.data['sources'], [])
        self.assertEqual(
            res.data['answer'],
            'This information is not available in the current product documentation.',
        )
        mock_gen.assert_not_called()

        conv = Conversation.objects.get(id=res.data['conversation_id'])
        msgs = list(conv.messages.all())
        self.assertEqual(len(msgs), 2)
        self.assertEqual(msgs[0].role, Message.Role.USER)
        self.assertEqual(msgs[1].role, Message.Role.ASSISTANT)
        self.assertEqual(msgs[1].sources, [])
        self.assertEqual(msgs[1].content, res.data['answer'])

    @patch('services.rag_service.generate_text')
    @patch('services.rag_service.search_knowledge_base')
    def test_explicit_product_switching_across_turns_in_general_conversation(
        self, mock_search, mock_gen
    ):
        from django.core.files.uploadedfile import SimpleUploadedFile

        s24_doc = Document.objects.create(
            product=self.galaxy,
            title='Samsung Galaxy S24 Specs',
            file=SimpleUploadedFile('s24_sw.txt', b'Battery: 4000 mAh.', content_type='text/plain'),
            file_type=Document.FileType.TXT,
            extracted_text='Battery: 4000 mAh.',
            status=Document.Status.COMPLETED,
            indexing_status=Document.IndexingStatus.INDEXED,
        )
        pixel_doc = Document.objects.create(
            product=self.pixel,
            title='Google Pixel 9 Specs',
            file=SimpleUploadedFile('pixel_sw.txt', b'Battery: 4700 mAh.', content_type='text/plain'),
            file_type=Document.FileType.TXT,
            extracted_text='Battery: 4700 mAh.',
            status=Document.Status.COMPLETED,
            indexing_status=Document.IndexingStatus.INDEXED,
        )

        mock_search.side_effect = [
            [
                {
                    'chunk_text': 'Samsung Galaxy S24 has a 4000 mAh battery.',
                    'product_id': self.galaxy.id,
                    'product_name': 'Samsung Galaxy S24',
                    'document_id': s24_doc.id,
                    'document_title': 'Samsung Galaxy S24 Specs',
                    'chunk_index': 0,
                    'similarity_score': 0.72,
                }
            ],
            [
                {
                    'chunk_text': 'Google Pixel 9 has a 4700 mAh battery.',
                    'product_id': self.pixel.id,
                    'product_name': 'Google Pixel 9',
                    'document_id': pixel_doc.id,
                    'document_title': 'Google Pixel 9 Specs',
                    'chunk_index': 0,
                    'similarity_score': 0.71,
                }
            ],
        ]
        mock_gen.side_effect = [
            'The Samsung Galaxy S24 has a 4000 mAh battery.',
            'The Google Pixel 9 has a 4700 mAh battery.',
        ]

        self.client.force_authenticate(user=self.user_a)

        res1 = self.client.post(
            self.chat_url,
            {'message': 'What is the battery capacity of Samsung Galaxy S24?'},
            format='json',
        )
        self.assertEqual(res1.status_code, status.HTTP_200_OK)
        conv_id = res1.data['conversation_id']

        res2 = self.client.post(
            self.chat_url,
            {'conversation_id': conv_id, 'message': 'What about Google Pixel 9?'},
            format='json',
        )
        self.assertEqual(res2.status_code, status.HTTP_200_OK)
        self.assertEqual(res2.data['sources'][0]['product_id'], self.pixel.id)

        second_query = mock_search.call_args_list[1].kwargs['query']
        self.assertIn('Google Pixel 9', second_query)
        self.assertIn('battery capacity', second_query)
        self.assertNotIn('Samsung Galaxy S24', second_query)
        self.assertIn(
            '<current_question>\nWhat about Google Pixel 9?\n</current_question>',
            mock_gen.call_args_list[1].kwargs['prompt'],
        )
        self.assertEqual(Message.objects.filter(conversation_id=conv_id).count(), 4)

    @patch('services.gemini_service.time.sleep')
    @patch('services.rag_service.search_knowledge_base')
    @patch('services.gemini_service.get_gemini_client')
    def test_diagnostic_logging_records_safe_metadata_without_sensitive_data(
        self, mock_get_client, mock_search, _mock_sleep
    ):
        from unittest.mock import MagicMock
        import httpx2
        from django.core.files.uploadedfile import SimpleUploadedFile
        from django.test import override_settings
        from google.genai import _interactions_errors as interactions_errors
        from services.chroma_service import VectorStoreError

        doc = Document.objects.create(
            product=self.galaxy,
            title='Diagnostic Manual',
            file=SimpleUploadedFile('diag.txt', b'Secret chunk text.', content_type='text/plain'),
            file_type=Document.FileType.TXT,
            extracted_text='Secret chunk text.',
            status=Document.Status.COMPLETED,
            indexing_status=Document.IndexingStatus.INDEXED,
        )

        secret_key = 'AIzaSecretDiagnosticKey9999'
        secret_question = 'UNIQUE_CUSTOMER_SECRET_PROMPT_XYZ'
        secret_chunk = 'UNIQUE_RETRIEVED_CHUNK_SECRET_ABC'
        secret_body_msg = 'SENSITIVE_UPSTREAM_BODY_LEAK_123'

        mock_search.return_value = [
            {
                'chunk_text': secret_chunk,
                'product_id': self.galaxy.id,
                'product_name': 'Samsung Galaxy S24',
                'document_id': doc.id,
                'document_title': 'Diagnostic Manual',
                'chunk_index': 0,
                'similarity_score': 0.80,
            }
        ]

        req = httpx2.Request('POST', 'https://generativelanguage.googleapis.com/v1beta/interactions')

        def make_resp(code):
            return httpx2.Response(status_code=code, request=req)

        self.client.force_authenticate(user=self.user_a)

        with override_settings(GEMINI_API_KEY=secret_key, GEMINI_MODEL='gemini-4-hydrogen'):
            # 1. Gemini HTTP 503 logged with upstream status.
            mock_client = MagicMock()
            mock_client.interactions.create.side_effect = interactions_errors.InternalServerError(
                'Error code: 503',
                response=make_resp(503),
                body={'error': {'code': 'unavailable', 'message': secret_body_msg, 'status': 'UNAVAILABLE'}},
            )
            mock_get_client.return_value = mock_client

            with self.assertLogs('chatbot.views', level='WARNING') as cm_503:
                res_503 = self.client.post(
                    self.chat_url,
                    {'product_id': self.galaxy.id, 'message': secret_question},
                    format='json',
                )
            self.assertEqual(res_503.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
            log_503 = '\n'.join(cm_503.output)
            self.assertIn('origin=Gemini', log_503)
            self.assertIn('exception_class=GeminiServiceError', log_503)
            self.assertIn('returned_http_status=503', log_503)
            self.assertIn('upstream_http_status=503', log_503)
            self.assertIn('upstream_api_status=UNAVAILABLE', log_503)
            self.assertIn('upstream_exception_class=InternalServerError', log_503)

            # 2. Gemini HTTP 400 logged accurately with INVALID_ARGUMENT.
            mock_client.interactions.create.side_effect = interactions_errors.BadRequestError(
                'Error code: 400',
                response=make_resp(400),
                body={'error': {'code': 'invalid_argument', 'message': secret_body_msg, 'status': 'INVALID_ARGUMENT'}},
            )
            with self.assertLogs('chatbot.views', level='WARNING') as cm_400:
                res_400 = self.client.post(
                    self.chat_url,
                    {'product_id': self.galaxy.id, 'message': secret_question},
                    format='json',
                )
            self.assertEqual(res_400.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
            log_400 = '\n'.join(cm_400.output)
            self.assertIn('origin=Gemini', log_400)
            self.assertIn('exception_class=GeminiServiceError', log_400)
            self.assertIn('returned_http_status=503', log_400)
            self.assertIn('upstream_http_status=400', log_400)
            self.assertIn('upstream_api_status=INVALID_ARGUMENT', log_400)
            self.assertIn('upstream_exception_class=BadRequestError', log_400)

            # 3. Connection failures distinguished from API errors (no upstream HTTP status).
            mock_client.interactions.create.side_effect = interactions_errors.APIConnectionError(
                message=f'Authorization Bearer {secret_key}',
                request=req,
            )
            with self.assertLogs('chatbot.views', level='WARNING') as cm_conn:
                res_conn = self.client.post(
                    self.chat_url,
                    {'product_id': self.galaxy.id, 'message': secret_question},
                    format='json',
                )
            self.assertEqual(res_conn.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
            log_conn = '\n'.join(cm_conn.output)
            self.assertIn('origin=Gemini', log_conn)
            self.assertIn('exception_class=GeminiNetworkError', log_conn)
            self.assertIn('returned_http_status=503', log_conn)
            self.assertIn('upstream_exception_class=APIConnectionError', log_conn)
            self.assertNotIn('upstream_http_status=', log_conn)

            # 4. Timeout and 429 rate-limit failures logged with accurate statuses.
            mock_client.interactions.create.side_effect = interactions_errors.APITimeoutError(request=req)
            with self.assertLogs('chatbot.views', level='WARNING') as cm_to:
                res_to = self.client.post(
                    self.chat_url,
                    {'product_id': self.galaxy.id, 'message': secret_question},
                    format='json',
                )
            self.assertEqual(res_to.status_code, status.HTTP_504_GATEWAY_TIMEOUT)
            log_to = '\n'.join(cm_to.output)
            self.assertIn('origin=Gemini', log_to)
            self.assertIn('exception_class=GeminiTimeoutError', log_to)
            self.assertIn('returned_http_status=504', log_to)
            self.assertIn('upstream_exception_class=APITimeoutError', log_to)

            mock_client.interactions.create.side_effect = interactions_errors.RateLimitError(
                'Error code: 429',
                response=make_resp(429),
                body={'error': {'code': 'too_many_requests', 'message': secret_body_msg, 'status': 'RESOURCE_EXHAUSTED'}},
            )
            with self.assertLogs('chatbot.views', level='WARNING') as cm_429:
                res_429 = self.client.post(
                    self.chat_url,
                    {'product_id': self.galaxy.id, 'message': secret_question},
                    format='json',
                )
            self.assertEqual(res_429.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
            log_429 = '\n'.join(cm_429.output)
            self.assertIn('origin=Gemini', log_429)
            self.assertIn('exception_class=GeminiRateLimitError', log_429)
            self.assertIn('returned_http_status=429', log_429)
            self.assertIn('upstream_http_status=429', log_429)
            self.assertIn('upstream_api_status=RESOURCE_EXHAUSTED', log_429)

            # 5. RAG retrieval failures identified separately and never expose sensitive text.
            mock_search.side_effect = VectorStoreError(f'{secret_chunk} {secret_key}')
            with self.assertLogs('chatbot.views', level='WARNING') as cm_rag:
                res_rag = self.client.post(
                    self.chat_url,
                    {'product_id': self.galaxy.id, 'message': secret_question},
                    format='json',
                )
            self.assertEqual(res_rag.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
            log_rag = '\n'.join(cm_rag.output)
            self.assertIn('origin=RAG', log_rag)
            self.assertIn('exception_class=RAGRetrievalError', log_rag)
            self.assertIn('returned_http_status=503', log_rag)

            combined_logs = '\n'.join([log_503, log_400, log_conn, log_to, log_429, log_rag])
            for sensitive in (secret_key, secret_question, secret_chunk, secret_body_msg, 'Traceback'):
                self.assertNotIn(sensitive, combined_logs)
