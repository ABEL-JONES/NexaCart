from rest_framework import serializers

from products.models import Product

from .models import Address, Order, OrderItem
from .services import ALLOWED_ADMIN_STATUS_TRANSITIONS


def _validate_non_blank(value: str, field_label: str) -> str:
    cleaned = (value or '').strip()
    if not cleaned:
        raise serializers.ValidationError(f'{field_label} cannot be blank.')
    return cleaned


class AddressSerializer(serializers.ModelSerializer):
    """Serializer for creating, updating, and displaying saved customer addresses."""

    class Meta:
        model = Address
        fields = (
            'id',
            'full_name',
            'phone_number',
            'address_line_1',
            'address_line_2',
            'city',
            'state',
            'postal_code',
            'country',
            'is_default',
            'created_at',
            'updated_at',
        )
        read_only_fields = ('id', 'created_at', 'updated_at')

    def validate_full_name(self, value):
        return _validate_non_blank(value, 'Full name')

    def validate_phone_number(self, value):
        cleaned = _validate_non_blank(value, 'Phone number')
        digits = ''.join(ch for ch in cleaned if ch.isdigit())
        if len(digits) < 7 or len(digits) > 15:
            raise serializers.ValidationError('Enter a valid phone number.')
        return cleaned

    def validate_address_line_1(self, value):
        return _validate_non_blank(value, 'Address line 1')

    def validate_city(self, value):
        return _validate_non_blank(value, 'City')

    def validate_state(self, value):
        return _validate_non_blank(value, 'State')

    def validate_postal_code(self, value):
        cleaned = _validate_non_blank(value, 'Postal code')
        if len(cleaned) < 3 or len(cleaned) > 12:
            raise serializers.ValidationError('Enter a valid postal code.')
        return cleaned

    def validate_country(self, value):
        return _validate_non_blank(value, 'Country')


class InlineShippingAddressSerializer(serializers.Serializer):
    """Serializer for inline shipping addresses submitted during checkout."""

    full_name = serializers.CharField(max_length=150)
    phone_number = serializers.CharField(max_length=20)
    address_line_1 = serializers.CharField(max_length=255)
    address_line_2 = serializers.CharField(max_length=255, required=False, allow_blank=True, default='')
    city = serializers.CharField(max_length=100)
    state = serializers.CharField(max_length=100)
    postal_code = serializers.CharField(max_length=20)
    country = serializers.CharField(max_length=100, required=False, default='India')
    is_default = serializers.BooleanField(required=False, default=False)

    def validate_full_name(self, value):
        return _validate_non_blank(value, 'Full name')

    def validate_phone_number(self, value):
        cleaned = _validate_non_blank(value, 'Phone number')
        digits = ''.join(ch for ch in cleaned if ch.isdigit())
        if len(digits) < 7 or len(digits) > 15:
            raise serializers.ValidationError('Enter a valid phone number.')
        return cleaned

    def validate_address_line_1(self, value):
        return _validate_non_blank(value, 'Address line 1')

    def validate_city(self, value):
        return _validate_non_blank(value, 'City')

    def validate_state(self, value):
        return _validate_non_blank(value, 'State')

    def validate_postal_code(self, value):
        cleaned = _validate_non_blank(value, 'Postal code')
        if len(cleaned) < 3 or len(cleaned) > 12:
            raise serializers.ValidationError('Enter a valid postal code.')
        return cleaned

    def validate_country(self, value):
        return _validate_non_blank(value, 'Country')


class OrderCreateSerializer(serializers.Serializer):
    """Input serializer for POST /api/orders/ checkout."""

    address_id = serializers.IntegerField(min_value=1, required=False, allow_null=True)
    shipping_address = InlineShippingAddressSerializer(required=False, allow_null=True)
    save_address = serializers.BooleanField(required=False, default=False)
    payment_method = serializers.ChoiceField(
        choices=Order.PaymentMethod.choices,
        default=Order.PaymentMethod.COD,
        required=False,
    )
    notes = serializers.CharField(
        max_length=500, required=False, allow_blank=True, default=''
    )
    idempotency_key = serializers.CharField(
        max_length=64, required=False, allow_blank=True, allow_null=True
    )

    def validate(self, attrs):
        has_address_id = attrs.get('address_id') is not None
        has_inline = attrs.get('shipping_address') is not None

        if has_address_id and has_inline:
            raise serializers.ValidationError(
                'Provide either address_id or shipping_address, not both.'
            )
        if not has_address_id and not has_inline:
            raise serializers.ValidationError(
                'Provide a saved address_id or an inline shipping_address.'
            )
        return attrs


class OrderItemSerializer(serializers.ModelSerializer):
    """Serializer for historical order item snapshots."""

    product_image = serializers.SerializerMethodField()

    class Meta:
        model = OrderItem
        fields = (
            'id',
            'product',
            'product_name',
            'product_brand',
            'product_image',
            'unit_price',
            'quantity',
            'line_total',
        )

    def get_product_image(self, obj: OrderItem) -> str:
        raw = obj.product_image or ''
        if not raw:
            return ''
        request = self.context.get('request')
        if request is not None and raw.startswith('/'):
            return request.build_absolute_uri(raw)
        return raw


class OrderListSerializer(serializers.ModelSerializer):
    """Summary serializer for listing customer or admin orders."""

    total_items = serializers.SerializerMethodField()
    customer_username = serializers.CharField(
        source='user.username', read_only=True
    )

    class Meta:
        model = Order
        fields = (
            'id',
            'order_number',
            'customer_username',
            'status',
            'payment_status',
            'payment_method',
            'total_amount',
            'total_items',
            'created_at',
            'updated_at',
        )

    def get_total_items(self, obj: Order) -> int:
        return sum(item.quantity for item in obj.items.all())


class OrderDetailSerializer(serializers.ModelSerializer):
    """Detailed serializer returning historical snapshots and immutable address."""

    items = OrderItemSerializer(many=True, read_only=True)
    total_items = serializers.SerializerMethodField()
    customer_username = serializers.CharField(
        source='user.username', read_only=True
    )

    class Meta:
        model = Order
        fields = (
            'id',
            'order_number',
            'customer_username',
            'status',
            'payment_status',
            'payment_method',
            'subtotal',
            'shipping_cost',
            'tax_amount',
            'discount_amount',
            'total_amount',
            'shipping_address',
            'source_address',
            'notes',
            'total_items',
            'items',
            'created_at',
            'updated_at',
        )

    def get_total_items(self, obj: Order) -> int:
        return sum(item.quantity for item in obj.items.all())


class AdminOrderListSerializer(OrderListSerializer):
    """Admin-only summary serializer adding customer email."""

    customer_email = serializers.EmailField(
        source='user.email', read_only=True
    )

    class Meta(OrderListSerializer.Meta):
        fields = OrderListSerializer.Meta.fields + ('customer_email',)


class AdminOrderDetailSerializer(OrderDetailSerializer):
    """Admin-only detail serializer exposing customer email and valid transitions."""

    customer_email = serializers.EmailField(
        source='user.email', read_only=True
    )
    allowed_transitions = serializers.SerializerMethodField()

    class Meta(OrderDetailSerializer.Meta):
        fields = OrderDetailSerializer.Meta.fields + (
            'customer_email',
            'allowed_transitions',
        )

    def get_allowed_transitions(self, obj: Order) -> list[str]:
        allowed = ALLOWED_ADMIN_STATUS_TRANSITIONS.get(obj.status, set())
        return [
            choice[0] for choice in Order.Status.choices if choice[0] in allowed
        ]


class AdminOrderStatusUpdateSerializer(serializers.Serializer):
    """Serializer for PATCH /api/orders/admin/<id>/status/."""

    status = serializers.ChoiceField(choices=Order.Status.choices, required=True)


class AdminLowStockProductSerializer(serializers.ModelSerializer):
    """Compact low-stock product serializer for the admin dashboard."""

    category_name = serializers.CharField(source='category.name', read_only=True)

    class Meta:
        model = Product
        fields = (
            'id',
            'name',
            'brand',
            'category_name',
            'stock_quantity',
            'price',
            'image',
            'is_active',
        )
