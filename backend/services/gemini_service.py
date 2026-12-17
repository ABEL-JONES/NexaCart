import math
import os
import re
import time
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any, List, Optional

import httpx2
import requests
from django.conf import settings
from google import genai
from google.genai import _interactions_errors as interactions_errors
from google.genai import errors as genai_errors

_API_KEY_PATTERN = re.compile(r'AIza[0-9A-Za-z\-_]{10,}')
_HEADER_KEY_PATTERN = re.compile(
    r'(x-goog-api-key|authorization)\s*[:=]\s*[\'"]?([^\s\'",}]+)',
    re.IGNORECASE,
)

MAX_TRANSIENT_RETRIES = 2
INITIAL_RETRY_DELAY_SECONDS = 1.0
BACKOFF_MULTIPLIER = 2.0
MAX_RETRY_DELAY_SECONDS = 15.0
DEFAULT_REQUEST_TIMEOUT_SECONDS = 35.0
MAX_TOTAL_GENERATION_SECONDS = 45.0
MIN_RETRY_REMAINING_SECONDS = 2.0
DEFAULT_THINKING_LEVEL = 'low'
DEFAULT_MAX_OUTPUT_TOKENS = 1024
ALLOWED_THINKING_LEVELS = frozenset({'minimal', 'low', 'medium', 'high', 'xhigh'})


class GeminiServiceError(Exception):
    """Base exception for Gemini API configuration and generation errors."""

    def __init__(
        self,
        message: str = '',
        *,
        upstream_status_code: Optional[int] = None,
        upstream_api_status: Optional[str] = None,
        upstream_exception_class: Optional[str] = None,
    ) -> None:
        super().__init__(message)
        self.upstream_status_code = upstream_status_code
        self.upstream_api_status = upstream_api_status or None
        self.upstream_exception_class = upstream_exception_class or None


class GeminiConfigurationError(GeminiServiceError):
    """Raised when required Gemini settings (API key or model) are missing."""


class GeminiAuthenticationError(GeminiServiceError):
    """Raised when Gemini API authentication or key permissions fail."""


class GeminiRateLimitError(GeminiServiceError):
    """Raised when Gemini API quota or rate limits (HTTP 429) are exceeded."""


class GeminiNetworkError(GeminiServiceError):
    """Raised when network or timeout errors prevent reaching the Gemini API."""


class GeminiTimeoutError(GeminiNetworkError):
    """Raised when a Gemini API request times out before completing."""


def _sanitize_diagnostic(raw_text: Any, secret_key: str = '', max_len: int = 300) -> str:
    """Return a concise diagnostic string with API keys and auth headers redacted."""
    text = str(raw_text or '').strip()
    if not text:
        return ''
    if secret_key:
        text = text.replace(secret_key, '[REDACTED]')
    text = _API_KEY_PATTERN.sub('[REDACTED_API_KEY]', text)
    text = _HEADER_KEY_PATTERN.sub(r'\1=[REDACTED]', text)
    text = ' '.join(text.split())
    if len(text) > max_len:
        return text[: max_len - 3] + '...'
    return text


def _extract_error_detail(exc: Exception, secret_key: str = '') -> str:
    """Extract a safe, user-facing error summary from an SDK exception."""
    body = getattr(exc, 'body', None)
    if isinstance(body, dict):
        nested = body.get('error') if isinstance(body.get('error'), dict) else body
        msg = nested.get('message') or getattr(exc, 'message', None) or ''
        if msg:
            return _sanitize_diagnostic(msg, secret_key=secret_key)

    details = getattr(exc, 'details', None)
    if isinstance(details, dict):
        nested = details.get('error') if isinstance(details.get('error'), dict) else details
        msg = nested.get('message') or getattr(exc, 'message', None) or ''
        if msg:
            return _sanitize_diagnostic(msg, secret_key=secret_key)

    msg = getattr(exc, 'message', None) or str(exc)
    return _sanitize_diagnostic(msg, secret_key=secret_key)


def get_gemini_api_key(api_key: Optional[str] = None) -> str:
    """Resolve and validate the backend Gemini API key without logging it."""
    raw_key = api_key if api_key is not None else (
        getattr(settings, 'GEMINI_API_KEY', '') or os.getenv('GEMINI_API_KEY', '')
    )
    cleaned_key = raw_key.strip() if isinstance(raw_key, str) else ''
    if not cleaned_key:
        raise GeminiConfigurationError(
            'GEMINI_API_KEY is not configured. Set it in backend/.env.'
        )
    return cleaned_key


def get_gemini_model_name(model: Optional[str] = None) -> str:
    """Resolve the configured Gemini model name from settings or .env."""
    raw_model = model if model is not None else (
        getattr(settings, 'GEMINI_MODEL', '') or os.getenv('GEMINI_MODEL', '')
    )
    cleaned_model = raw_model.strip() if isinstance(raw_model, str) else ''
    if not cleaned_model:
        raise GeminiConfigurationError(
            'GEMINI_MODEL is not configured. Set it in backend/.env.'
        )
    return cleaned_model


def _disable_sdk_retries(client: Any) -> None:
    """Disable Interactions SDK internal HTTP retries so bounded app retries own the budget."""
    try:
        interactions_resource = getattr(client, 'interactions', None)
        sdk_config = getattr(interactions_resource, 'sdk_configuration', None)
        if sdk_config is None:
            return
        from google.genai._gaos.utils import RetryConfig

        current_retry_config = getattr(sdk_config, 'retry_config', None)
        if isinstance(current_retry_config, RetryConfig):
            sdk_config.retry_config = RetryConfig('none', None, False, max_retries=0)
    except Exception:
        return


def get_gemini_client(api_key: Optional[str] = None) -> genai.Client:
    """Initialize and return a Google GenAI client using the backend API key."""
    resolved_key = get_gemini_api_key(api_key=api_key)
    try:
        client = genai.Client(api_key=resolved_key)
        _disable_sdk_retries(client)
        return client
    except Exception as exc:
        detail = _sanitize_diagnostic(exc, secret_key=resolved_key)
        raise GeminiServiceError(
            f'Failed to initialize the Gemini API client ({type(exc).__name__}): {detail}',
            upstream_exception_class=type(exc).__name__,
        ) from None


_CODE_TO_API_STATUS = {
    'RESOURCE_EXHAUSTED': 'RESOURCE_EXHAUSTED',
    'TOO_MANY_REQUESTS': 'RESOURCE_EXHAUSTED',
    'RATE_LIMIT_EXCEEDED': 'RESOURCE_EXHAUSTED',
    'DEADLINE_EXCEEDED': 'DEADLINE_EXCEEDED',
    'REQUEST_TIMEOUT': 'DEADLINE_EXCEEDED',
    'GATEWAY_TIMEOUT': 'DEADLINE_EXCEEDED',
    'TIMEOUT': 'DEADLINE_EXCEEDED',
    'UNAVAILABLE': 'UNAVAILABLE',
    'SERVICE_UNAVAILABLE': 'UNAVAILABLE',
    'UNAUTHENTICATED': 'UNAUTHENTICATED',
    'PERMISSION_DENIED': 'PERMISSION_DENIED',
    'NOT_FOUND': 'NOT_FOUND',
    'INVALID_ARGUMENT': 'INVALID_ARGUMENT',
}


def _extract_error_field(exc: Exception, field_name: str) -> Any:
    """Read an error attribute from exc or nested body/details error payloads."""
    direct = getattr(exc, field_name, None)
    if direct is not None and direct != '':
        return direct

    for container_attr in ('body', 'details'):
        container = getattr(exc, container_attr, None)
        if isinstance(container, dict):
            nested = (
                container.get('error')
                if isinstance(container.get('error'), dict)
                else container
            )
            value = nested.get(field_name)
            if value is not None and value != '':
                return value
    return None


def _extract_status_code_and_api_status(exc: Exception) -> tuple[Optional[int], str]:
    """Normalize HTTP status code and canonical API status from flat or nested SDK errors."""
    raw_status_code = getattr(exc, 'status_code', None)
    raw_code = _extract_error_field(exc, 'code')

    status_code: Optional[int] = None
    for candidate in (raw_status_code, raw_code):
        if isinstance(candidate, int) and not isinstance(candidate, bool):
            status_code = candidate
            break
        if isinstance(candidate, str) and candidate.strip().isdigit():
            status_code = int(candidate.strip())
            break

    raw_status = _extract_error_field(exc, 'status')
    api_status = str(raw_status).strip().upper() if raw_status is not None else ''
    if not api_status and isinstance(raw_code, str):
        api_status = _CODE_TO_API_STATUS.get(raw_code.strip().upper(), '')
    elif api_status in _CODE_TO_API_STATUS:
        api_status = _CODE_TO_API_STATUS[api_status]

    api_status = re.sub(r'[^A-Z0-9_.-]', '', api_status)[:64]
    return status_code, api_status


def _raise_mapped_status_error(
    status_code: Optional[int],
    api_status: str,
    detail: str,
    model_name: str,
    upstream_exception_class: Optional[str] = None,
) -> None:
    """Map HTTP status codes and API status strings to safe GeminiServiceError subclasses."""
    suffix = f': {detail}' if detail else '.'
    meta = {
        'upstream_status_code': status_code,
        'upstream_api_status': api_status or None,
        'upstream_exception_class': upstream_exception_class,
    }

    if status_code in (401, 403) or api_status in ('UNAUTHENTICATED', 'PERMISSION_DENIED'):
        raise GeminiAuthenticationError(
            f'Gemini API authentication failed (HTTP {status_code or "auth"}){suffix}',
            **meta,
        ) from None

    if status_code == 429 or api_status == 'RESOURCE_EXHAUSTED':
        raise GeminiRateLimitError(
            f'Gemini API rate limit or quota exceeded (HTTP {status_code or 429}){suffix}',
            **meta,
        ) from None

    if status_code in (408, 504) or api_status == 'DEADLINE_EXCEEDED':
        raise GeminiTimeoutError(
            f'Gemini API request timed out (HTTP {status_code or "timeout"}){suffix}',
            **meta,
        ) from None

    if status_code == 404 or api_status == 'NOT_FOUND':
        raise GeminiServiceError(
            f'Configured Gemini model "{model_name}" was not found or is unavailable (HTTP 404){suffix}',
            **meta,
        ) from None

    if status_code == 400 or api_status == 'INVALID_ARGUMENT':
        if 'model' in detail.lower():
            raise GeminiServiceError(
                f'Configured Gemini model "{model_name}" was rejected (HTTP 400){suffix}',
                **meta,
            ) from None
        raise GeminiServiceError(
            f'Gemini API rejected the request (HTTP 400){suffix}',
            **meta,
        ) from None

    raise GeminiServiceError(
        f'Gemini API request failed (HTTP {status_code or "unknown"}){suffix}',
        **meta,
    ) from None


def _handle_api_error(exc: Exception, model_name: str, secret_key: str = '') -> None:
    """Handle both google.genai.errors.APIError and _interactions_errors.APIError."""
    exc_name = type(exc).__name__
    if isinstance(exc, interactions_errors.APITimeoutError):
        detail = _extract_error_detail(exc, secret_key=secret_key)
        raise GeminiTimeoutError(
            f'Unable to reach the Gemini API ({exc_name}): {detail}',
            upstream_exception_class=exc_name,
        ) from None

    if isinstance(exc, interactions_errors.APIConnectionError):
        detail = _extract_error_detail(exc, secret_key=secret_key)
        raise GeminiNetworkError(
            f'Unable to reach the Gemini API ({exc_name}): {detail}',
            upstream_exception_class=exc_name,
        ) from None

    status_code, api_status = _extract_status_code_and_api_status(exc)
    detail = _extract_error_detail(exc, secret_key=secret_key)
    _raise_mapped_status_error(
        status_code=status_code,
        api_status=api_status,
        detail=detail,
        model_name=model_name,
        upstream_exception_class=exc_name,
    )


def _is_transient_unavailable_error(exc: Exception) -> bool:
    """Return True only for transient HTTP 503 / UNAVAILABLE server errors."""
    status_code, api_status = _extract_status_code_and_api_status(exc)
    return status_code == 503 or api_status == 'UNAVAILABLE'


def _raise_for_interaction_errors(
    errors: Any,
    model_name: str,
    secret_key: str = '',
) -> None:
    """Classify Errors returned inside an Interaction payload before falling back cleanly."""
    items = errors if isinstance(errors, (list, tuple)) else [errors]
    err_detail = _sanitize_diagnostic(errors, secret_key=secret_key)

    last_status_code: Optional[int] = None
    last_api_status: Optional[str] = None

    for item in items:
        if isinstance(item, dict):
            raw_code = item.get('code')
            raw_status = item.get('status')
            raw_message = item.get('message')
        else:
            raw_code = getattr(item, 'code', None)
            raw_status = getattr(item, 'status', None)
            raw_message = getattr(item, 'message', None)

        fake_exc = type('_InteractionPayloadError', (), {
            'status_code': raw_code if isinstance(raw_code, int) else None,
            'code': raw_code,
            'status': raw_status,
        })()
        status_code, api_status = _extract_status_code_and_api_status(fake_exc)
        last_status_code = status_code if status_code is not None else last_status_code
        last_api_status = api_status or last_api_status
        item_detail = _sanitize_diagnostic(raw_message or err_detail, secret_key=secret_key)

        if (
            status_code in (401, 403, 404, 400, 408, 429, 504)
            or api_status in (
                'UNAUTHENTICATED',
                'PERMISSION_DENIED',
                'RESOURCE_EXHAUSTED',
                'DEADLINE_EXCEEDED',
                'NOT_FOUND',
                'INVALID_ARGUMENT',
            )
        ):
            _raise_mapped_status_error(
                status_code=status_code,
                api_status=api_status,
                detail=item_detail,
                model_name=model_name,
                upstream_exception_class='InteractionError',
            )

    raise GeminiServiceError(
        f'Gemini returned an interaction error: {err_detail}',
        upstream_status_code=last_status_code,
        upstream_api_status=last_api_status,
        upstream_exception_class='InteractionError',
    )


def _parse_retry_after_seconds(exc: Exception) -> Optional[float]:
    """Extract a bounded Retry-After delay in seconds from SDK exception/response headers."""
    raw_value = getattr(exc, 'retry_after', None)

    if raw_value is None:
        response = getattr(exc, 'response', None)
        headers = getattr(response, 'headers', None) if response is not None else None
        if headers is not None:
            raw_value = headers.get('Retry-After') or headers.get('retry-after')

    if raw_value is None:
        return None

    if isinstance(raw_value, (int, float)):
        return max(0.0, float(raw_value))

    text = str(raw_value).strip()
    if not text:
        return None

    try:
        return max(0.0, float(text))
    except ValueError:
        pass

    try:
        target_dt = parsedate_to_datetime(text)
        if target_dt.tzinfo is None:
            target_dt = target_dt.replace(tzinfo=timezone.utc)
        delta = (target_dt - datetime.now(timezone.utc)).total_seconds()
        return max(0.0, delta)
    except (TypeError, ValueError):
        return None


def _compute_retry_delay(retry_attempt: int, exc: Exception) -> float:
    """Compute bounded exponential backoff delay, honoring Retry-After if present."""
    backoff_delay = INITIAL_RETRY_DELAY_SECONDS * (BACKOFF_MULTIPLIER ** retry_attempt)
    retry_after = _parse_retry_after_seconds(exc)
    if retry_after is not None:
        backoff_delay = max(backoff_delay, retry_after)
    return min(backoff_delay, MAX_RETRY_DELAY_SECONDS)


def generate_text(
    prompt: str,
    model: Optional[str] = None,
    system_instruction: Optional[str] = None,
    client: Optional[genai.Client] = None,
    timeout: Optional[float] = None,
    thinking_level: Optional[str] = None,
    max_output_tokens: Optional[int] = None,
) -> str:
    """Send a text prompt via the Gemini Interactions API and return generated text."""
    if not isinstance(prompt, str) or not prompt.strip():
        raise GeminiServiceError('Prompt text cannot be empty.')

    effective_timeout = (
        DEFAULT_REQUEST_TIMEOUT_SECONDS if timeout is None else timeout
    )
    if (
        isinstance(effective_timeout, bool)
        or not isinstance(effective_timeout, (int, float))
        or not math.isfinite(effective_timeout)
        or effective_timeout <= 0
    ):
        raise GeminiServiceError('Request timeout must be a positive number of seconds.')
    effective_timeout = float(effective_timeout)

    resolved_thinking_level = (
        DEFAULT_THINKING_LEVEL
        if thinking_level is None
        else (thinking_level.strip().lower() if isinstance(thinking_level, str) else '')
    )
    if resolved_thinking_level not in ALLOWED_THINKING_LEVELS:
        raise GeminiServiceError('Invalid Gemini thinking_level configuration.')

    resolved_max_output_tokens = (
        DEFAULT_MAX_OUTPUT_TOKENS if max_output_tokens is None else max_output_tokens
    )
    if (
        isinstance(resolved_max_output_tokens, bool)
        or not isinstance(resolved_max_output_tokens, int)
        or resolved_max_output_tokens <= 0
    ):
        raise GeminiServiceError('max_output_tokens must be a positive integer.')

    model_name = get_gemini_model_name(model=model)
    active_client = client if client is not None else get_gemini_client()
    _disable_sdk_retries(active_client)
    secret_key = getattr(settings, 'GEMINI_API_KEY', '') or os.getenv('GEMINI_API_KEY', '')

    request_kwargs = {
        'model': model_name,
        'input': prompt.strip(),
        'generation_config': {
            'thinking_level': resolved_thinking_level,
            'max_output_tokens': resolved_max_output_tokens,
        },
    }
    if system_instruction and system_instruction.strip():
        request_kwargs['system_instruction'] = system_instruction.strip()

    total_budget_seconds = max(MAX_TOTAL_GENERATION_SECONDS, effective_timeout)
    overall_deadline = time.monotonic() + total_budget_seconds

    for attempt in range(MAX_TRANSIENT_RETRIES + 1):
        remaining_budget = overall_deadline - time.monotonic()
        if remaining_budget <= 0:
            raise GeminiTimeoutError(
                'Gemini API request exceeded the allowed response time budget.',
                upstream_api_status='LOCAL_BUDGET_EXCEEDED',
                upstream_exception_class='BudgetDeadlineExceeded',
            )
        attempt_timeout = (
            effective_timeout
            if attempt == 0
            else round(min(effective_timeout, remaining_budget), 3)
        )
        attempt_kwargs = {
            **request_kwargs,
            'timeout': attempt_timeout,
        }
        try:
            interaction = active_client.interactions.create(**attempt_kwargs)
            break
        except (
            interactions_errors.GeminiNextGenAPIClientError,
            genai_errors.APIError,
        ) as exc:
            # APITimeoutError subclasses APIConnectionError -> GeminiNextGenAPIClientError;
            # it has no transient 503 status and must not be retried here.
            if attempt < MAX_TRANSIENT_RETRIES and _is_transient_unavailable_error(exc):
                raw_retry_after = _parse_retry_after_seconds(exc)
                delay = _compute_retry_delay(attempt, exc)
                effective_wait = max(delay, raw_retry_after or 0.0)
                remaining_after_sleep = overall_deadline - (time.monotonic() + effective_wait)
                if (
                    (raw_retry_after is None or raw_retry_after <= MAX_RETRY_DELAY_SECONDS)
                    and remaining_after_sleep >= MIN_RETRY_REMAINING_SECONDS
                ):
                    time.sleep(delay)
                    continue
            _handle_api_error(exc, model_name=model_name, secret_key=secret_key)
        except genai_errors.ContinuationInterruptedError as exc:
            cause = getattr(exc, '__cause__', None)
            if isinstance(
                cause,
                (interactions_errors.GeminiNextGenAPIClientError, genai_errors.APIError),
            ):
                _handle_api_error(cause, model_name=model_name, secret_key=secret_key)
            if isinstance(cause, (TimeoutError, httpx2.TimeoutException, requests.Timeout)):
                detail = _sanitize_diagnostic(cause, secret_key=secret_key)
                raise GeminiTimeoutError(
                    f'Gemini generation timed out ({type(cause).__name__}): {detail}',
                    upstream_exception_class=type(cause).__name__,
                ) from None
            detail = _sanitize_diagnostic(cause or exc, secret_key=secret_key)
            raise GeminiServiceError(
                f'Gemini generation was interrupted ({type(exc).__name__}): {detail}',
                upstream_exception_class=type(cause or exc).__name__,
            ) from None
        except (
            httpx2.HTTPError,
            requests.RequestException,
            TimeoutError,
            ConnectionError,
            OSError,
        ) as exc:
            detail = _sanitize_diagnostic(exc, secret_key=secret_key)
            if isinstance(exc, (TimeoutError, httpx2.TimeoutException, requests.Timeout)):
                raise GeminiTimeoutError(
                    f'Unable to reach the Gemini API ({type(exc).__name__}): {detail}',
                    upstream_exception_class=type(exc).__name__,
                ) from None
            raise GeminiNetworkError(
                f'Unable to reach the Gemini API ({type(exc).__name__}): {detail}',
                upstream_exception_class=type(exc).__name__,
            ) from None
        except GeminiServiceError:
            raise
        except Exception as exc:
            detail = _sanitize_diagnostic(exc, secret_key=secret_key)
            raise GeminiServiceError(
                f'Unexpected Gemini SDK error ({type(exc).__name__}): {detail}',
                upstream_exception_class=type(exc).__name__,
            ) from None

    if getattr(interaction, 'errors', None):
        _raise_for_interaction_errors(
            interaction.errors,
            model_name=model_name,
            secret_key=secret_key,
        )

    output_text = (getattr(interaction, 'output_text', None) or '').strip()
    if not output_text:
        raise GeminiServiceError(
            'Gemini returned an empty response.',
            upstream_api_status='EMPTY_OUTPUT_TEXT',
            upstream_exception_class='EmptyInteractionOutput',
        )

    return output_text


def list_available_models(client: Optional[genai.Client] = None) -> List[str]:
    """List model identifiers accessible to the configured Gemini API key."""
    active_client = client if client is not None else get_gemini_client()
    secret_key = getattr(settings, 'GEMINI_API_KEY', '') or os.getenv('GEMINI_API_KEY', '')
    try:
        return [
            model.name
            for model in active_client.models.list()
            if getattr(model, 'name', None)
        ]
    except (
        interactions_errors.GeminiNextGenAPIClientError,
        genai_errors.APIError,
    ) as exc:
        _handle_api_error(exc, model_name='models.list', secret_key=secret_key)
    except (
        httpx2.HTTPError,
        requests.RequestException,
        TimeoutError,
        ConnectionError,
        OSError,
    ) as exc:
        detail = _sanitize_diagnostic(exc, secret_key=secret_key)
        raise GeminiNetworkError(
            f'Unable to list Gemini models ({type(exc).__name__}): {detail}',
            upstream_exception_class=type(exc).__name__,
        ) from None
    except Exception as exc:
        detail = _sanitize_diagnostic(exc, secret_key=secret_key)
        raise GeminiServiceError(
            f'Failed to list available Gemini models ({type(exc).__name__}): {detail}',
            upstream_exception_class=type(exc).__name__,
        ) from None
    return []
