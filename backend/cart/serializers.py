from decimal import Decimal

from rest_framework import serializers

from products.models import Product
from products.serializers import CategorySummarySerializer

from .models import Cart, CartItem


def evaluate_cart_item_availability(item: CartItem) -> tuple[bool, str | None]:
    """Determine whether a persisted cart item can currently be purchased."""
    product = item.product
    if not product.is_active or not product.category.is_active:
        return False, 'This product is currently unavailable.'
    if product.stock_quantity == 0:
        return False, 'This product is currently out of stock.'
    if item.quantity > product.stock_quantity:
        return (
            False,
            f'Only {product.stock_quantity} unit(s) available in stock.',
        )
    return True, None


class CartProductSerializer(serializers.ModelSerializer):
    """Product snapshot serialized inside each cart line item."""

    category = CategorySummarySerializer(read_only=True)

    class Meta:
        model = Product
        fields = (
            'id',
            'name',
            'slug',
            'brand',
            'price',
            'original_price',
            'image',
            'stock_quantity',
            'is_active',
            'category',
        )


class CartItemSerializer(serializers.ModelSerializer):
    """Serializer for a CartItem with server-computed pricing and availability."""

    product = CartProductSerializer(read_only=True)
    unit_price = serializers.SerializerMethodField()
    line_total = serializers.SerializerMethodField()
    is_available = serializers.SerializerMethodField()
    availability_message = serializers.SerializerMethodField()

    class Meta:
        model = CartItem
        fields = (
            'id',
            'product',
            'quantity',
            'unit_price',
            'line_total',
            'is_available',
            'availability_message',
        )

    def get_unit_price(self, obj: CartItem) -> str:
        unit = Decimal(obj.product.price).quantize(Decimal('0.01'))
        return f'{unit:.2f}'

    def get_line_total(self, obj: CartItem) -> str:
        total = (Decimal(obj.product.price) * obj.quantity).quantize(Decimal('0.01'))
        return f'{total:.2f}'

    def get_is_available(self, obj: CartItem) -> bool:
        available, _ = evaluate_cart_item_availability(obj)
        return available

    def get_availability_message(self, obj: CartItem) -> str | None:
        _, message = evaluate_cart_item_availability(obj)
        return message


class CartSerializer(serializers.ModelSerializer):
    """Serializer for the user's Cart including available payable totals."""

    items = CartItemSerializer(many=True, read_only=True)
    total_items = serializers.SerializerMethodField()
    subtotal = serializers.SerializerMethodField()
    total = serializers.SerializerMethodField()

    class Meta:
        model = Cart
        fields = (
            'id',
            'items',
            'total_items',
            'subtotal',
            'total',
            'updated_at',
        )

    def _compute_subtotal(self, obj: Cart) -> Decimal:
        subtotal = Decimal('0.00')
        for item in obj.items.all():
            available, _ = evaluate_cart_item_availability(item)
            if available:
                subtotal += Decimal(item.product.price) * item.quantity
        return subtotal.quantize(Decimal('0.01'))

    def get_total_items(self, obj: Cart) -> int:
        return sum(item.quantity for item in obj.items.all())

    def get_subtotal(self, obj: Cart) -> str:
        return f'{self._compute_subtotal(obj):.2f}'

    def get_total(self, obj: Cart) -> str:
        return f'{self._compute_subtotal(obj):.2f}'


class AddCartItemSerializer(serializers.Serializer):
    """Validated input for POST /api/cart/items/."""

    product_id = serializers.IntegerField(min_value=1, required=True)
    quantity = serializers.IntegerField(min_value=1, default=1, required=False)


class UpdateCartItemSerializer(serializers.Serializer):
    """Validated input for PATCH /api/cart/items/<item_id>/."""

    quantity = serializers.IntegerField(min_value=1, required=True)
