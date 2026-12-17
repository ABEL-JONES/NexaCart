from rest_framework import serializers

from products.models import Product

from .models import Conversation, Message


class MessageSerializer(serializers.ModelSerializer):
    """Serializer for individual user and assistant chat messages."""

    class Meta:
        model = Message
        fields = ('id', 'role', 'content', 'sources', 'created_at')
        read_only_fields = fields


class ConversationListSerializer(serializers.ModelSerializer):
    """Summary serializer for listing the authenticated user's conversations."""

    product_name = serializers.CharField(
        source='product.name',
        read_only=True,
        default=None,
    )
    message_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Conversation
        fields = (
            'id',
            'product',
            'product_name',
            'title',
            'is_active',
            'message_count',
            'created_at',
            'updated_at',
        )
        read_only_fields = fields


class ConversationDetailSerializer(serializers.ModelSerializer):
    """Detailed serializer returning a conversation and its ordered messages."""

    product_name = serializers.CharField(
        source='product.name',
        read_only=True,
        default=None,
    )
    messages = MessageSerializer(many=True, read_only=True)

    class Meta:
        model = Conversation
        fields = (
            'id',
            'product',
            'product_name',
            'title',
            'is_active',
            'created_at',
            'updated_at',
            'messages',
        )
        read_only_fields = fields


class ChatRequestSerializer(serializers.Serializer):
    """Input serializer for POST /api/chatbot/chat/."""

    conversation_id = serializers.IntegerField(
        required=False,
        allow_null=True,
        min_value=1,
    )
    product_id = serializers.IntegerField(
        required=False,
        allow_null=True,
        min_value=1,
    )
    message = serializers.CharField(
        required=True,
        allow_blank=False,
        max_length=2000,
    )

    def validate_message(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Message cannot be blank.')
        return cleaned

    def validate_product_id(self, value):
        if value is not None:
            exists = Product.objects.filter(
                pk=value,
                is_active=True,
                category__is_active=True,
            ).exists()
            if not exists:
                raise serializers.ValidationError(
                    f'Product with ID {value} does not exist or is unavailable.'
                )
        return value
