import logging

from django.db import transaction
from django.db.models import Count
from django.shortcuts import get_object_or_404
from rest_framework import filters, mixins, status, viewsets
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from products.models import Product
from services.gemini_service import (
    GeminiAuthenticationError,
    GeminiConfigurationError,
    GeminiNetworkError,
    GeminiRateLimitError,
    GeminiServiceError,
    GeminiTimeoutError,
)
from services.rag_service import (
    RAGRetrievalError,
    RAGValidationError,
    generate_product_answer,
)

from .models import Conversation, Message, build_conversation_title
from .serializers import (
    ChatRequestSerializer,
    ConversationDetailSerializer,
    ConversationListSerializer,
)

logger = logging.getLogger(__name__)


def _log_chat_failure(origin: str, exc: Exception, returned_status: int) -> None:
    """Record sanitized metadata for chat failures without exposing keys, prompts, or messages."""
    upstream_status_code = getattr(exc, 'upstream_status_code', None)
    upstream_api_status = getattr(exc, 'upstream_api_status', None)
    upstream_exception_class = getattr(exc, 'upstream_exception_class', None)

    parts = [
        f'origin={origin}',
        f'exception_class={type(exc).__name__}',
        f'returned_http_status={returned_status}',
    ]
    if upstream_status_code is not None:
        parts.append(f'upstream_http_status={upstream_status_code}')
    if upstream_api_status:
        parts.append(f'upstream_api_status={upstream_api_status}')
    if upstream_exception_class:
        parts.append(f'upstream_exception_class={upstream_exception_class}')

    logger.warning('Chatbot request failed (%s)', ', '.join(parts))


class ChatView(APIView):
    """Handle authenticated customer product-knowledge chat turns."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = ChatRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        conversation_id = serializer.validated_data.get('conversation_id')
        product_id = serializer.validated_data.get('product_id')
        message_text = serializer.validated_data['message']

        conversation = None
        if conversation_id is not None:
            conversation = get_object_or_404(
                Conversation.objects.select_related('product').filter(
                    user=request.user,
                    is_active=True,
                ),
                pk=conversation_id,
            )

            if product_id is not None and conversation.product_id is None:
                raise ValidationError(
                    {'product_id': 'Cannot assign a product_id to a general conversation.'}
                )
            if (
                product_id is not None
                and conversation.product_id is not None
                and product_id != conversation.product_id
            ):
                raise ValidationError(
                    {
                        'product_id': (
                            'The supplied product_id does not match this '
                            "conversation's product."
                        )
                    }
                )
            effective_product_id = conversation.product_id
        else:
            effective_product_id = product_id

        try:
            rag_result = generate_product_answer(
                question=message_text,
                product_id=effective_product_id,
                conversation=conversation,
                conversation_user=request.user,
            )
        except RAGValidationError as exc:
            return Response(
                {'detail': str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except RAGRetrievalError as exc:
            _log_chat_failure('RAG', exc, status.HTTP_503_SERVICE_UNAVAILABLE)
            return Response(
                {
                    'detail': (
                        'Product knowledge retrieval is temporarily unavailable. '
                        'Please try again later.'
                    )
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        except GeminiRateLimitError as exc:
            _log_chat_failure('Gemini', exc, status.HTTP_429_TOO_MANY_REQUESTS)
            return Response(
                {
                    'detail': (
                        'The AI assistant is currently busy (rate limit exceeded). '
                        'Please try again shortly.'
                    )
                },
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )
        except (GeminiAuthenticationError, GeminiConfigurationError) as exc:
            _log_chat_failure('Gemini', exc, status.HTTP_503_SERVICE_UNAVAILABLE)
            return Response(
                {'detail': 'AI assistant service is currently unavailable.'},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        except GeminiTimeoutError as exc:
            _log_chat_failure('Gemini', exc, status.HTTP_504_GATEWAY_TIMEOUT)
            return Response(
                {
                    'detail': (
                        'The AI assistant timed out while generating a response. '
                        'Please try again.'
                    )
                },
                status=status.HTTP_504_GATEWAY_TIMEOUT,
            )
        except (GeminiNetworkError, GeminiServiceError) as exc:
            _log_chat_failure('Gemini', exc, status.HTTP_503_SERVICE_UNAVAILABLE)
            return Response(
                {
                    'detail': (
                        'The AI assistant is temporarily unavailable. '
                        'Please try again later.'
                    )
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        with transaction.atomic():
            if conversation is None:
                product_obj = (
                    Product.objects.filter(pk=effective_product_id).first()
                    if effective_product_id is not None
                    else None
                )
                conversation = Conversation.objects.create(
                    user=request.user,
                    product=product_obj,
                    title=build_conversation_title(message_text),
                )

            Message.objects.create(
                conversation=conversation,
                role=Message.Role.USER,
                content=message_text,
            )
            Message.objects.create(
                conversation=conversation,
                role=Message.Role.ASSISTANT,
                content=rag_result['answer'],
                sources=rag_result.get('sources') or [],
            )
            conversation.save(update_fields=['updated_at'])

        return Response(
            {
                'conversation_id': conversation.id,
                'answer': rag_result['answer'],
                'sources': rag_result.get('sources') or [],
                'has_context': bool(rag_result.get('has_context')),
            },
            status=status.HTTP_200_OK,
        )


class ConversationViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """List, retrieve, and delete the authenticated user's own conversations."""

    permission_classes = [IsAuthenticated]
    filter_backends = [filters.OrderingFilter]
    ordering_fields = ['updated_at', 'created_at']
    ordering = ['-updated_at', '-id']

    def get_queryset(self):
        queryset = Conversation.objects.filter(
            user=self.request.user,
            is_active=True,
        ).select_related('product')

        if self.action == 'list':
            return queryset.annotate(message_count=Count('messages'))
        if self.action == 'retrieve':
            return queryset.prefetch_related('messages')
        return queryset

    def get_serializer_class(self):
        if self.action == 'retrieve':
            return ConversationDetailSerializer
        return ConversationListSerializer
