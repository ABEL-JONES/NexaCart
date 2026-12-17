from io import StringIO
from types import SimpleNamespace
from unittest.mock import MagicMock, call, patch

import httpx2
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import SimpleTestCase, override_settings
from google.genai import _interactions_continuation as interactions_continuation
from google.genai import _interactions_errors as interactions_errors
from google.genai import errors as genai_errors

from services.gemini_service import (
    DEFAULT_MAX_OUTPUT_TOKENS,
    DEFAULT_REQUEST_TIMEOUT_SECONDS,
    DEFAULT_THINKING_LEVEL,
    GeminiAuthenticationError,
    GeminiConfigurationError,
    GeminiNetworkError,
    GeminiRateLimitError,
    GeminiServiceError,
    GeminiTimeoutError,
    generate_text,
    get_gemini_client,
    get_gemini_model_name,
)


def _make_httpx_response(status_code: int, headers=None):
    request = httpx2.Request('POST', 'https://generativelanguage.googleapis.com/v1beta/interactions')
    return httpx2.Response(status_code=status_code, headers=headers or {}, request=request)


class GeminiServiceTests(SimpleTestCase):
    """Unit tests for Gemini configuration, Interactions error handling, and command."""

    @override_settings(GEMINI_API_KEY='')
    def test_missing_api_key_raises_configuration_error(self):
        with patch.dict('os.environ', {'GEMINI_API_KEY': ''}, clear=False):
            with self.assertRaises(GeminiConfigurationError):
                get_gemini_client()

    @override_settings(GEMINI_MODEL='')
    def test_missing_model_raises_configuration_error(self):
        with patch.dict('os.environ', {'GEMINI_MODEL': ''}, clear=False):
            with self.assertRaises(GeminiConfigurationError):
                get_gemini_model_name()

    @override_settings(GEMINI_API_KEY='fake-secret-key-for-test', GEMINI_MODEL='gemini-4-hydrogen')
    def test_client_initialization_passes_api_key(self):
        with patch('services.gemini_service.genai.Client') as mock_client_cls:
            get_gemini_client()
            mock_client_cls.assert_called_once_with(api_key='fake-secret-key-for-test')

    @override_settings(GEMINI_API_KEY='fake-secret-key-for-test', GEMINI_MODEL='gemini-4-hydrogen')
    def test_generate_text_uses_interactions_api_and_returns_text(self):
        mock_client = MagicMock()
        mock_client.interactions.create.return_value = SimpleNamespace(
            output_text='  It answers customer questions from product docs. It cites accurate sources.  ',
            errors=None,
        )

        result = generate_text(
            prompt='Explain what an e-commerce product knowledge assistant does in two sentences.',
            client=mock_client,
        )

        self.assertEqual(
            result,
            'It answers customer questions from product docs. It cites accurate sources.',
        )
        self.assertEqual(DEFAULT_THINKING_LEVEL, 'low')
        mock_client.interactions.create.assert_called_once_with(
            model='gemini-4-hydrogen',
            input='Explain what an e-commerce product knowledge assistant does in two sentences.',
            generation_config={
                'thinking_level': 'low',
                'max_output_tokens': DEFAULT_MAX_OUTPUT_TOKENS,
            },
            timeout=DEFAULT_REQUEST_TIMEOUT_SECONDS,
        )
        sent_config = mock_client.interactions.create.call_args.kwargs['generation_config']
        self.assertNotEqual(sent_config['thinking_level'], 'minimal')

    @override_settings(GEMINI_API_KEY='fake-secret-key-for-test', GEMINI_MODEL='gemini-4-hydrogen')
    def test_empty_prompt_rejected(self):
        mock_client = MagicMock()
        with self.assertRaises(GeminiServiceError):
            generate_text('   ', client=mock_client)
        mock_client.interactions.create.assert_not_called()

    @override_settings(GEMINI_API_KEY='AIzaFakeKey1234567890Secret', GEMINI_MODEL='gemini-4-hydrogen')
    def test_interactions_authentication_error_handled_without_exposing_key(self):
        mock_client = MagicMock()
        mock_client.interactions.create.side_effect = interactions_errors.AuthenticationError(
            'Error code: 401',
            response=_make_httpx_response(401),
            body={'error': {'code': 401, 'message': 'API key AIzaFakeKey1234567890Secret is invalid', 'status': 'UNAUTHENTICATED'}},
        )

        with self.assertRaises(GeminiAuthenticationError) as ctx:
            generate_text('Hello', client=mock_client)

        msg = str(ctx.exception)
        self.assertIn('401', msg)
        self.assertNotIn('AIzaFakeKey1234567890Secret', msg)

    @override_settings(GEMINI_API_KEY='fake-secret-key-for-test', GEMINI_MODEL='gemini-4-hydrogen')
    def test_interactions_not_found_and_bad_model_distinguished_from_auth(self):
        mock_client = MagicMock()
        mock_client.interactions.create.side_effect = interactions_errors.NotFoundError(
            'Error code: 404',
            response=_make_httpx_response(404),
            body={'error': {'code': 404, 'message': 'Model gemini-4-hydrogen is not found.', 'status': 'NOT_FOUND'}},
        )

        with self.assertRaises(GeminiServiceError) as ctx:
            generate_text('Hello', client=mock_client)

        self.assertNotIsInstance(ctx.exception, GeminiAuthenticationError)
        self.assertIn('404', str(ctx.exception))
        self.assertIn('gemini-4-hydrogen', str(ctx.exception))

        mock_client.interactions.create.side_effect = interactions_errors.BadRequestError(
            'Error code: 400',
            response=_make_httpx_response(400),
            body={'error': {'code': 400, 'message': 'Unsupported model specified.'}},
        )
        with self.assertRaises(GeminiServiceError) as bad_ctx:
            generate_text('Hello', client=mock_client)
        self.assertIn('400', str(bad_ctx.exception))
        self.assertIn('model', str(bad_ctx.exception).lower())

    @override_settings(GEMINI_API_KEY='fake-secret-key-for-test', GEMINI_MODEL='gemini-4-hydrogen')
    def test_interactions_rate_limit_429_error_handled(self):
        mock_client = MagicMock()
        mock_client.interactions.create.side_effect = interactions_errors.RateLimitError(
            'Error code: 429',
            response=_make_httpx_response(429),
            body={'error': {'code': 429, 'message': 'Quota exceeded for free tier.'}},
        )

        with self.assertRaises(GeminiRateLimitError) as ctx:
            generate_text('Hello', client=mock_client)

        self.assertIn('429', str(ctx.exception))

    @override_settings(GEMINI_API_KEY='fake-secret-key-for-test', GEMINI_MODEL='gemini-4-hydrogen')
    def test_interactions_connection_and_timeout_errors_handled(self):
        mock_client = MagicMock()
        req = httpx2.Request('POST', 'https://generativelanguage.googleapis.com/v1beta/interactions')
        mock_client.interactions.create.side_effect = interactions_errors.APIConnectionError(
            message='DNS resolution failed',
            request=req,
        )

        with self.assertRaises(GeminiNetworkError) as conn_ctx:
            generate_text('Hello', client=mock_client)
        self.assertIn('APIConnectionError', str(conn_ctx.exception))

        mock_client.interactions.create.side_effect = interactions_errors.APITimeoutError(
            request=req,
        )
        with self.assertRaises(GeminiNetworkError) as timeout_ctx:
            generate_text('Hello', client=mock_client)
        self.assertIn('APITimeoutError', str(timeout_ctx.exception))

    @override_settings(GEMINI_API_KEY='AIzaFakeKey1234567890Secret', GEMINI_MODEL='gemini-4-hydrogen')
    def test_unexpected_sdk_error_includes_sanitized_diagnostic(self):
        mock_client = MagicMock()
        mock_client.interactions.create.side_effect = RuntimeError(
            'Unexpected parser failure with x-goog-api-key=AIzaFakeKey1234567890Secret'
        )

        with self.assertRaises(GeminiServiceError) as ctx:
            generate_text('Hello', client=mock_client)

        msg = str(ctx.exception)
        self.assertIn('RuntimeError', msg)
        self.assertNotIn('AIzaFakeKey1234567890Secret', msg)

    @override_settings(GEMINI_API_KEY='fake-secret-key-for-test', GEMINI_MODEL='gemini-4-hydrogen')
    def test_legacy_genai_api_error_429_still_handled(self):
        mock_client = MagicMock()
        mock_client.interactions.create.side_effect = genai_errors.ClientError(
            429,
            {'error': {'code': 429, 'message': 'Quota exceeded', 'status': 'RESOURCE_EXHAUSTED'}},
        )

        with self.assertRaises(GeminiRateLimitError) as ctx:
            generate_text('Hello', client=mock_client)

        self.assertIn('429', str(ctx.exception))

    @override_settings(GEMINI_API_KEY='fake-secret-key-for-test', GEMINI_MODEL='gemini-4-hydrogen')
    def test_management_command_success_and_missing_key_failure(self):
        out = StringIO()
        mock_client = MagicMock()
        mock_client.interactions.create.return_value = SimpleNamespace(
            output_text='Sentence one. Sentence two.',
            errors=None,
        )

        with patch('chatbot.management.commands.test_gemini.get_gemini_client', return_value=mock_client):
            call_command('test_gemini', stdout=out)

        output = out.getvalue()
        self.assertIn('Gemini connectivity test succeeded!', output)
        self.assertIn('Sentence one. Sentence two.', output)
        self.assertNotIn('fake-secret-key-for-test', output)

    @override_settings(GEMINI_API_KEY='')
    def test_management_command_fails_cleanly_when_key_missing(self):
        with patch.dict('os.environ', {'GEMINI_API_KEY': ''}, clear=False):
            with self.assertRaises(CommandError) as ctx:
                call_command('test_gemini')
        self.assertIn('GEMINI_API_KEY', str(ctx.exception))

    @override_settings(GEMINI_API_KEY='fake-secret-key-for-test', GEMINI_MODEL='gemini-4-hydrogen')
    @patch('services.gemini_service.time.sleep')
    def test_503_retries_with_increasing_delay_and_succeeds(self, mock_sleep):
        err_503 = interactions_errors.InternalServerError(
            'Error code: 503',
            response=_make_httpx_response(503),
            body={'error': {'code': 503, 'message': 'High demand, temporary spike.', 'status': 'UNAVAILABLE'}},
        )
        ok_resp = SimpleNamespace(output_text='Recovered response.', errors=None)

        mock_client = MagicMock()
        mock_client.interactions.create.side_effect = [err_503, err_503, ok_resp]

        result = generate_text('Hello', client=mock_client)

        self.assertEqual(result, 'Recovered response.')
        self.assertEqual(mock_client.interactions.create.call_count, 3)
        self.assertEqual(mock_sleep.call_args_list, [call(1.0), call(2.0)])

    @override_settings(GEMINI_API_KEY='fake-secret-key-for-test', GEMINI_MODEL='gemini-4-hydrogen')
    @patch('services.gemini_service.time.sleep')
    def test_503_respects_retry_after_header_bounded(self, mock_sleep):
        err_503 = interactions_errors.InternalServerError(
            'Error code: 503',
            response=_make_httpx_response(503, headers={'Retry-After': '5'}),
            body={'error': {'code': 503, 'message': 'Temporarily unavailable.'}},
        )
        ok_resp = SimpleNamespace(output_text='Done after Retry-After.', errors=None)

        mock_client = MagicMock()
        mock_client.interactions.create.side_effect = [err_503, ok_resp]

        result = generate_text('Hello', client=mock_client)

        self.assertEqual(result, 'Done after Retry-After.')
        mock_sleep.assert_called_once_with(5.0)

    @override_settings(GEMINI_API_KEY='fake-secret-key-for-test', GEMINI_MODEL='gemini-4-hydrogen')
    @patch('services.gemini_service.time.sleep')
    def test_503_stops_after_max_two_retries(self, mock_sleep):
        err_503 = interactions_errors.InternalServerError(
            'Error code: 503',
            response=_make_httpx_response(503),
            body={'error': {'code': 503, 'message': 'Still overloaded.'}},
        )

        mock_client = MagicMock()
        mock_client.interactions.create.side_effect = [err_503, err_503, err_503]

        with self.assertRaises(GeminiServiceError) as ctx:
            generate_text('Hello', client=mock_client)

        self.assertIn('503', str(ctx.exception))
        self.assertEqual(mock_client.interactions.create.call_count, 3)
        self.assertEqual(mock_sleep.call_args_list, [call(1.0), call(2.0)])

    @override_settings(GEMINI_API_KEY='fake-secret-key-for-test', GEMINI_MODEL='gemini-4-hydrogen')
    @patch('services.gemini_service.time.sleep')
    def test_authentication_and_4xx_errors_are_not_retried(self, mock_sleep):
        mock_client = MagicMock()
        mock_client.interactions.create.side_effect = interactions_errors.AuthenticationError(
            'Error code: 401',
            response=_make_httpx_response(401),
            body={'error': {'code': 401, 'message': 'Invalid API key.'}},
        )

        with self.assertRaises(GeminiAuthenticationError):
            generate_text('Hello', client=mock_client)

        self.assertEqual(mock_client.interactions.create.call_count, 1)
        mock_sleep.assert_not_called()

        mock_client.interactions.create.reset_mock()
        mock_client.interactions.create.side_effect = interactions_errors.NotFoundError(
            'Error code: 404',
            response=_make_httpx_response(404),
            body={'error': {'code': 404, 'message': 'Model not found.'}},
        )
        with self.assertRaises(GeminiServiceError):
            generate_text('Hello', client=mock_client)

        self.assertEqual(mock_client.interactions.create.call_count, 1)
        mock_sleep.assert_not_called()

    @override_settings(GEMINI_API_KEY='fake-secret-key-for-test', GEMINI_MODEL='gemini-4-hydrogen')
    def test_generate_text_accepts_custom_timeout_and_rejects_invalid_timeout(self):
        mock_client = MagicMock()
        mock_client.interactions.create.return_value = SimpleNamespace(
            output_text='Custom timeout answer.',
            errors=None,
        )

        result = generate_text('Hello', client=mock_client, timeout=18.5)
        self.assertEqual(result, 'Custom timeout answer.')
        mock_client.interactions.create.assert_called_once_with(
            model='gemini-4-hydrogen',
            input='Hello',
            generation_config={
                'thinking_level': DEFAULT_THINKING_LEVEL,
                'max_output_tokens': DEFAULT_MAX_OUTPUT_TOKENS,
            },
            timeout=18.5,
        )

        for bad_timeout in (0, -5, True, float('nan'), '35'):
            with self.subTest(bad_timeout=bad_timeout):
                with self.assertRaises(GeminiServiceError):
                    generate_text('Hello', client=mock_client, timeout=bad_timeout)

    @override_settings(GEMINI_API_KEY='fake-secret-key-for-test', GEMINI_MODEL='gemini-4-hydrogen')
    def test_generation_config_defaults_overrides_and_validation(self):
        mock_client = MagicMock()
        mock_client.interactions.create.return_value = SimpleNamespace(
            output_text='Configured output.',
            errors=None,
        )

        result = generate_text(
            'Hello',
            system_instruction='Stay grounded.',
            client=mock_client,
            thinking_level='medium',
            max_output_tokens=1536,
        )
        self.assertEqual(result, 'Configured output.')
        mock_client.interactions.create.assert_called_once_with(
            model='gemini-4-hydrogen',
            input='Hello',
            system_instruction='Stay grounded.',
            generation_config={
                'thinking_level': 'medium',
                'max_output_tokens': 1536,
            },
            timeout=DEFAULT_REQUEST_TIMEOUT_SECONDS,
        )

        for bad_level in ('', 'extreme', 123):
            with self.subTest(bad_level=bad_level):
                with self.assertRaises(GeminiServiceError):
                    generate_text('Hello', client=mock_client, thinking_level=bad_level)

        for bad_tokens in (0, -100, True, 12.5, '1024'):
            with self.subTest(bad_tokens=bad_tokens):
                with self.assertRaises(GeminiServiceError):
                    generate_text('Hello', client=mock_client, max_output_tokens=bad_tokens)

    @override_settings(GEMINI_API_KEY='fake-secret-key-for-test', GEMINI_MODEL='gemini-4-hydrogen')
    @patch('services.gemini_service.time.sleep')
    def test_timeout_errors_map_to_gemini_timeout_error_without_retries(self, mock_sleep):
        request = httpx2.Request('POST', 'https://generativelanguage.googleapis.com/v1beta/interactions')
        mock_client = MagicMock()
        mock_client.interactions.create.side_effect = interactions_errors.APITimeoutError(
            request=request,
        )

        with self.assertRaises(GeminiTimeoutError) as ctx:
            generate_text('Hello', client=mock_client)

        self.assertIsInstance(ctx.exception, GeminiNetworkError)
        self.assertIn('APITimeoutError', str(ctx.exception))
        self.assertEqual(mock_client.interactions.create.call_count, 1)
        mock_sleep.assert_not_called()

        mock_client.interactions.create.reset_mock()
        mock_client.interactions.create.side_effect = (
            interactions_continuation.ContinuationTimeoutError('Call deadline exceeded')
        )

        with self.assertRaises(GeminiTimeoutError) as ctx:
            generate_text('Hello', client=mock_client)

        self.assertIsInstance(ctx.exception, GeminiNetworkError)
        self.assertIn('ContinuationTimeoutError', str(ctx.exception))
        self.assertEqual(mock_client.interactions.create.call_count, 1)
        mock_sleep.assert_not_called()

        mock_client.interactions.create.reset_mock()
        mock_client.interactions.create.side_effect = httpx2.ReadTimeout(
            'The read operation timed out',
            request=request,
        )

        with self.assertRaises(GeminiTimeoutError) as ctx:
            generate_text('Hello', client=mock_client)

        self.assertIsInstance(ctx.exception, GeminiNetworkError)
        self.assertIn('ReadTimeout', str(ctx.exception))
        self.assertEqual(mock_client.interactions.create.call_count, 1)
        mock_sleep.assert_not_called()

    @override_settings(GEMINI_API_KEY='fake-secret-key-for-test', GEMINI_MODEL='gemini-4-hydrogen')
    @patch('services.gemini_service.time.sleep')
    @patch('services.gemini_service.time.monotonic', side_effect=[0.0, 0.1, 43.5])
    def test_503_stops_retrying_when_total_budget_exhausted(self, _mock_monotonic, mock_sleep):
        err_503 = interactions_errors.InternalServerError(
            'Error code: 503',
            response=_make_httpx_response(503),
            body={'error': {'code': 503, 'message': 'Still overloaded.'}},
        )

        mock_client = MagicMock()
        mock_client.interactions.create.side_effect = err_503

        with self.assertRaises(GeminiServiceError) as ctx:
            generate_text('Hello', client=mock_client)

        self.assertIn('503', str(ctx.exception))
        self.assertEqual(mock_client.interactions.create.call_count, 1)
        mock_sleep.assert_not_called()

    @override_settings(GEMINI_API_KEY='fake-secret-key-for-test', GEMINI_MODEL='gemini-4-hydrogen')
    @patch('services.gemini_service.time.sleep')
    def test_http_408_504_and_deadline_exceeded_map_to_gemini_timeout_error_without_retries(self, mock_sleep):
        mock_client = MagicMock()

        err_408 = interactions_errors.APIStatusError(
            'Error code: 408',
            response=_make_httpx_response(408),
            body={'error': {'code': 'request_timeout', 'message': 'Request timed out.'}},
        )
        mock_client.interactions.create.side_effect = err_408
        with self.assertRaises(GeminiTimeoutError) as ctx_408:
            generate_text('Hello', client=mock_client)
        self.assertIn('408', str(ctx_408.exception))
        self.assertEqual(mock_client.interactions.create.call_count, 1)

        mock_client.interactions.create.reset_mock()
        err_504 = interactions_errors.InternalServerError(
            'Error code: 504',
            response=_make_httpx_response(504),
            body={'error': {'code': 'gateway_timeout', 'message': 'Gateway timeout.', 'status': 'DEADLINE_EXCEEDED'}},
        )
        mock_client.interactions.create.side_effect = err_504
        with self.assertRaises(GeminiTimeoutError) as ctx_504:
            generate_text('Hello', client=mock_client)
        self.assertIn('504', str(ctx_504.exception))
        self.assertEqual(mock_client.interactions.create.call_count, 1)

        mock_client.interactions.create.reset_mock()
        err_deadline = interactions_errors.InternalServerError(
            'Error code: 500',
            response=_make_httpx_response(500),
            body={'error': {'code': 'deadline', 'message': 'Upstream deadline exceeded.', 'status': 'DEADLINE_EXCEEDED'}},
        )
        mock_client.interactions.create.side_effect = err_deadline
        with self.assertRaises(GeminiTimeoutError):
            generate_text('Hello', client=mock_client)
        self.assertEqual(mock_client.interactions.create.call_count, 1)
        mock_sleep.assert_not_called()

    @override_settings(GEMINI_API_KEY='fake-secret-key-for-test', GEMINI_MODEL='gemini-4-hydrogen')
    @patch('services.gemini_service.time.sleep')
    def test_nested_resource_exhausted_and_429_fail_fast_without_retries(self, mock_sleep):
        mock_client = MagicMock()

        # Interactions APIStatusError has .status = None and nests RESOURCE_EXHAUSTED in body['error']['status'].
        err_nested_quota = interactions_errors.BadRequestError(
            'Error code: 400',
            response=_make_httpx_response(400),
            body={
                'error': {
                    'code': 'too_many_requests',
                    'message': 'Per-minute quota exhausted.',
                    'status': 'RESOURCE_EXHAUSTED',
                }
            },
        )
        mock_client.interactions.create.side_effect = err_nested_quota
        with self.assertRaises(GeminiRateLimitError) as ctx_nested:
            generate_text('Hello', client=mock_client)
        self.assertIn('quota', str(ctx_nested.exception).lower())
        self.assertEqual(mock_client.interactions.create.call_count, 1)

        mock_client.interactions.create.reset_mock()
        mock_client.interactions.create.side_effect = interactions_errors.RateLimitError(
            'Error code: 429',
            response=_make_httpx_response(429, headers={'Retry-After': '30'}),
            body={'error': {'code': 'too_many_requests', 'message': 'Rate limit exceeded.', 'status': 'RESOURCE_EXHAUSTED'}},
        )
        with self.assertRaises(GeminiRateLimitError):
            generate_text('Hello', client=mock_client)
        self.assertEqual(mock_client.interactions.create.call_count, 1)
        mock_sleep.assert_not_called()

    @override_settings(GEMINI_API_KEY='fake-secret-key-for-test', GEMINI_MODEL='gemini-4-hydrogen')
    @patch('services.gemini_service.time.sleep')
    def test_nested_unavailable_and_legacy_sdk_503_retry_bounded(self, mock_sleep):
        mock_client = MagicMock()

        nested_unavailable = interactions_errors.InternalServerError(
            'Error code: 500',
            response=_make_httpx_response(500),
            body={'error': {'code': 'unavailable', 'message': 'Temporary unavailable.', 'status': 'UNAVAILABLE'}},
        )
        ok_resp = SimpleNamespace(output_text='Recovered from nested unavailable.', errors=None)
        mock_client.interactions.create.side_effect = [nested_unavailable, ok_resp]

        result = generate_text('Hello', client=mock_client)
        self.assertEqual(result, 'Recovered from nested unavailable.')
        self.assertEqual(mock_client.interactions.create.call_count, 2)
        mock_sleep.assert_called_once_with(1.0)

        mock_sleep.reset_mock()
        mock_client.interactions.create.reset_mock()
        legacy_503 = genai_errors.ServerError(
            503,
            {'error': {'code': 503, 'message': 'Model overloaded.', 'status': 'UNAVAILABLE'}},
        )
        mock_client.interactions.create.side_effect = [legacy_503, legacy_503, legacy_503]

        with self.assertRaises(GeminiServiceError) as ctx_503:
            generate_text('Hello', client=mock_client)
        self.assertIn('503', str(ctx_503.exception))
        self.assertEqual(mock_client.interactions.create.call_count, 3)
        self.assertEqual(mock_sleep.call_args_list, [call(1.0), call(2.0)])

    @override_settings(GEMINI_API_KEY='fake-secret-key-for-test', GEMINI_MODEL='gemini-4-hydrogen')
    @patch('services.gemini_service.time.sleep')
    def test_503_long_retry_after_header_skipped_without_sleeping(self, mock_sleep):
        err_503 = interactions_errors.InternalServerError(
            'Error code: 503',
            response=_make_httpx_response(503, headers={'Retry-After': '60'}),
            body={'error': {'code': 503, 'message': 'Try again in a minute.'}},
        )
        mock_client = MagicMock()
        mock_client.interactions.create.side_effect = err_503

        with self.assertRaises(GeminiServiceError) as ctx:
            generate_text('Hello', client=mock_client)

        self.assertIn('503', str(ctx.exception))
        self.assertEqual(mock_client.interactions.create.call_count, 1)
        mock_sleep.assert_not_called()

    @override_settings(GEMINI_API_KEY='fake-secret-key-for-test', GEMINI_MODEL='gemini-4-hydrogen')
    def test_interaction_errors_payload_classified_by_code_or_status(self):
        mock_client = MagicMock()

        cases = [
            ([SimpleNamespace(code='RESOURCE_EXHAUSTED', message='Quota exceeded')], GeminiRateLimitError),
            ([{'code': 429, 'message': 'Too many requests'}], GeminiRateLimitError),
            ([SimpleNamespace(code='DEADLINE_EXCEEDED', message='Generation timed out')], GeminiTimeoutError),
            ([{'code': 504, 'message': 'Upstream timeout'}], GeminiTimeoutError),
            ([{'code': 'UNAUTHENTICATED', 'message': 'Invalid credentials'}], GeminiAuthenticationError),
            ([SimpleNamespace(code='INTERNAL', message='Generic server failure')], GeminiServiceError),
        ]

        for errors_payload, expected_exc in cases:
            with self.subTest(errors_payload=errors_payload):
                mock_client.interactions.create.return_value = SimpleNamespace(
                    output_text='',
                    errors=errors_payload,
                )
                with self.assertRaises(expected_exc):
                    generate_text('Hello', client=mock_client)

    @override_settings(GEMINI_API_KEY='fake-secret-key-for-test', GEMINI_MODEL='gemini-4-hydrogen')
    def test_continuation_interrupted_unwraps_underlying_causes(self):
        mock_client = MagicMock()
        req = httpx2.Request('POST', 'https://generativelanguage.googleapis.com/v1beta/interactions')

        def make_interrupted(cause):
            exc = genai_errors.ContinuationInterruptedError('Interrupted after partial decode')
            exc.__cause__ = cause
            return exc

        cases = [
            (
                interactions_errors.RateLimitError(
                    'Error code: 429',
                    response=_make_httpx_response(429),
                    body={'error': {'code': 'too_many_requests', 'message': 'Quota', 'status': 'RESOURCE_EXHAUSTED'}},
                ),
                GeminiRateLimitError,
            ),
            (
                interactions_errors.InternalServerError(
                    'Error code: 504',
                    response=_make_httpx_response(504),
                    body={'error': {'code': 'gateway_timeout', 'message': 'Gateway timeout'}},
                ),
                GeminiTimeoutError,
            ),
            (
                interactions_errors.APIConnectionError(message='Connection dropped', request=req),
                GeminiNetworkError,
            ),
            (TimeoutError('Continuation hop timed out'), GeminiTimeoutError),
            (RuntimeError('Stream interrupted cleanly'), GeminiServiceError),
        ]

        for cause, expected_exc in cases:
            with self.subTest(cause=type(cause).__name__):
                mock_client.interactions.create.side_effect = make_interrupted(cause)
                with self.assertRaises(expected_exc):
                    generate_text('Hello', client=mock_client)

    @override_settings(GEMINI_API_KEY='fake-secret-key-for-test', GEMINI_MODEL='gemini-4-hydrogen')
    def test_http_403_permission_denied_maps_to_authentication_error(self):
        mock_client = MagicMock()
        mock_client.interactions.create.side_effect = interactions_errors.PermissionDeniedError(
            'Error code: 403',
            response=_make_httpx_response(403),
            body={'error': {'code': 'permission_denied', 'message': 'Key lacks access.', 'status': 'PERMISSION_DENIED'}},
        )

        with self.assertRaises(GeminiAuthenticationError) as ctx:
            generate_text('Hello', client=mock_client)

        self.assertIn('403', str(ctx.exception))

    @override_settings(GEMINI_API_KEY='fake-secret-key-for-test', GEMINI_MODEL='gemini-4-hydrogen')
    @patch('services.gemini_service.time.sleep')
    def test_real_sdk_client_does_not_stack_sdk_retries_on_429_or_503(self, mock_sleep):
        import json
        from google import genai as real_genai

        # 429 must fail fast with 1 total HTTP attempt (no SDK retries, no app retries).
        attempts_429 = []

        def transport_429(request):
            attempts_429.append(request)
            return httpx2.Response(
                429,
                content=json.dumps(
                    {'error': {'code': 'too_many_requests', 'message': 'Quota exceeded', 'status': 'RESOURCE_EXHAUSTED'}}
                ).encode(),
                headers={'content-type': 'application/json'},
            )

        client_429 = real_genai.Client(
            api_key='fake-secret-key-for-test',
            http_options={'httpx_client': httpx2.Client(transport=httpx2.MockTransport(transport_429))},
        )
        with self.assertRaises(GeminiRateLimitError):
            generate_text('Hello', client=client_429)
        self.assertEqual(len(attempts_429), 1)
        mock_sleep.assert_not_called()

        # 503 must run only app-level retries (max 3 total HTTP attempts, not 3 * 5 = 15).
        attempts_503 = []

        def transport_503(request):
            attempts_503.append(request)
            return httpx2.Response(
                503,
                content=json.dumps(
                    {'error': {'code': 'unavailable', 'message': 'Busy', 'status': 'UNAVAILABLE'}}
                ).encode(),
                headers={'content-type': 'application/json'},
            )

        client_503 = real_genai.Client(
            api_key='fake-secret-key-for-test',
            http_options={'httpx_client': httpx2.Client(transport=httpx2.MockTransport(transport_503))},
        )
        with self.assertRaises(GeminiServiceError):
            generate_text('Hello', client=client_503)
        self.assertEqual(len(attempts_503), 3)
        self.assertEqual(mock_sleep.call_args_list, [call(1.0), call(2.0)])
