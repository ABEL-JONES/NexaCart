from decimal import Decimal
from typing import Optional

from django.contrib.auth import get_user_model
from django.db import transaction
from rest_framework.exceptions import ValidationError

from cart.models import Cart, CartItem
from products.models import Product

from .models import Address, Order, OrderItem, generate_order_number

User = get_user_model()

CUSTOMER_CANCELLABLE_STATUSES = {
    Order.Status.PENDING,
    Order.Status.CONFIRMED,
}

ALLOWED_ADMIN_STATUS_TRANSITIONS = {
    Order.Status.PENDING: {
        Order.Status.CONFIRMED,
        Order.Status.PROCESSING,
        Order.Status.CANCELLED,
    },
    Order.Status.CONFIRMED: {
        Order.Status.PROCESSING,
        Order.Status.SHIPPED,
        Order.Status.CANCELLED,
    },
    Order.Status.PROCESSING: {
        Order.Status.SHIPPED,
        Order.Status.DELIVERED,
        Order.Status.CANCELLED,
    },
    Order.Status.SHIPPED: {
        Order.Status.DELIVERED,
    },
    Order.Status.DELIVERED: set(),
    Order.Status.CANCELLED: set(),
}


def create_user_address(user, validated_data: dict) -> Address:
    """Create an Address with transaction-safe single-default enforcement."""
    with transaction.atomic():
        User.objects.select_for_update().get(pk=user.pk)
        has_existing = Address.objects.filter(user=user).exists()
        make_default = bool(validated_data.get('is_default')) or not has_existing

        if make_default:
            Address.objects.filter(user=user, is_default=True).update(is_default=False)

        payload = {**validated_data, 'is_default': make_default}
        return Address.objects.create(user=user, **payload)


def update_user_address(address: Address, validated_data: dict) -> Address:
    """Update an Address while preserving at least one default when addresses exist."""
    with transaction.atomic():
        User.objects.select_for_update().get(pk=address.user_id)
        locked_address = Address.objects.select_for_update().get(pk=address.pk)

        requested_default = validated_data.get('is_default')
        for field, value in validated_data.items():
            setattr(locked_address, field, value)

        if requested_default is True:
            Address.objects.filter(user=address.user, is_default=True).exclude(
                pk=locked_address.pk
            ).update(is_default=False)
        elif requested_default is False:
            other_exists = (
                Address.objects.filter(user=address.user)
                .exclude(pk=locked_address.pk)
                .exists()
            )
            if not other_exists:
                locked_address.is_default = True
            else:
                other_default_exists = (
                    Address.objects.filter(user=address.user, is_default=True)
                    .exclude(pk=locked_address.pk)
                    .exists()
                )
                if not other_default_exists:
                    replacement = (
                        Address.objects.filter(user=address.user)
                        .exclude(pk=locked_address.pk)
                        .order_by('-updated_at', '-id')
                        .first()
                    )
                    if replacement:
                        replacement.is_default = True
                        replacement.save(update_fields=['is_default', 'updated_at'])

        locked_address.save()
        return locked_address


def delete_user_address(address: Address) -> None:
    """Delete an Address and promote a replacement default if needed."""
    with transaction.atomic():
        User.objects.select_for_update().get(pk=address.user_id)
        locked_address = Address.objects.select_for_update().get(pk=address.pk)
        was_default = locked_address.is_default
        user = locked_address.user
        locked_address.delete()

        if was_default:
            replacement = (
                Address.objects.filter(user=user)
                .order_by('-updated_at', '-id')
                .first()
            )
            if replacement:
                replacement.is_default = True
                replacement.save(update_fields=['is_default', 'updated_at'])


def _restore_order_stock(locked_order: Order) -> None:
    """Idempotently restore reserved stock for an order inside an active transaction."""
    if not locked_order.stock_deducted:
        return

    items = list(
        locked_order.items.filter(product__isnull=False).order_by('product_id')
    )
    product_ids = [item.product_id for item in items]
    if product_ids:
        products_by_id = {
            prod.id: prod
            for prod in Product.objects.select_for_update()
            .filter(id__in=product_ids)
            .order_by('id')
        }
        for item in items:
            product = products_by_id.get(item.product_id)
            if product is not None:
                product.stock_quantity += item.quantity
                product.save(update_fields=['stock_quantity', 'updated_at'])

    locked_order.stock_deducted = False


def place_order_from_cart(
    *,
    user,
    address_id: Optional[int] = None,
    shipping_address_data: Optional[dict] = None,
    save_address: bool = False,
    payment_method: str = Order.PaymentMethod.COD,
    notes: str = '',
    idempotency_key: Optional[str] = None,
) -> tuple[Order, bool]:
    """
    Create an Order atomically from the authenticated user's Cart.

    Returns (order, created) where created=False indicates an idempotent replay.
    """
    normalized_key = (idempotency_key or '').strip() or None

    with transaction.atomic():
        # Locking the User's Cart serializes concurrent checkout calls from the same user.
        cart, _ = Cart.objects.select_for_update().get_or_create(user=user)

        if normalized_key is not None:
            existing_order = (
                Order.objects.prefetch_related('items')
                .filter(user=user, idempotency_key=normalized_key)
                .first()
            )
            if existing_order is not None:
                return existing_order, False

        cart_items = list(
            CartItem.objects.select_for_update()
            .filter(cart=cart)
            .order_by('product_id', 'id')
        )
        if not cart_items:
            raise ValidationError(
                {'cart': 'Your shopping cart is empty. Add items before checking out.'}
            )

        # Resolve shipping address snapshot (and optionally save inline address).
        source_address = None
        if address_id is not None:
            source_address = Address.objects.filter(pk=address_id, user=user).first()
            if source_address is None:
                raise ValidationError(
                    {'address_id': 'Selected delivery address was not found.'}
                )
            address_snapshot = source_address.to_snapshot()
        elif shipping_address_data is not None:
            address_snapshot = {
                'full_name': shipping_address_data['full_name'],
                'phone_number': shipping_address_data['phone_number'],
                'address_line_1': shipping_address_data['address_line_1'],
                'address_line_2': shipping_address_data.get('address_line_2', ''),
                'city': shipping_address_data['city'],
                'state': shipping_address_data['state'],
                'postal_code': shipping_address_data['postal_code'],
                'country': shipping_address_data.get('country') or 'India',
            }
            if save_address:
                source_address = create_user_address(
                    user,
                    {
                        **address_snapshot,
                        'is_default': bool(shipping_address_data.get('is_default', False)),
                    },
                )
        else:
            raise ValidationError(
                {'shipping_address': 'A delivery address is required for checkout.'}
            )

        # Lock all referenced products in deterministic ascending ID order to avoid deadlocks.
        product_ids = [item.product_id for item in cart_items]
        products_by_id = {
            prod.id: prod
            for prod in Product.objects.select_for_update()
            .select_related('category')
            .filter(id__in=product_ids)
            .order_by('id')
        }

        subtotal = Decimal('0.00')
        order_items_to_create = []

        for item in cart_items:
            product = products_by_id.get(item.product_id)
            if (
                product is None
                or not product.is_active
                or not product.category.is_active
            ):
                prod_label = product.name if product is not None else f'ID {item.product_id}'
                raise ValidationError(
                    {
                        'items': (
                            f'"{prod_label}" is no longer available. '
                            'Please remove unavailable items from your cart.'
                        )
                    }
                )

            if product.stock_quantity == 0:
                raise ValidationError(
                    {
                        'items': (
                            f'"{product.name}" is currently out of stock. '
                            'Please remove it from your cart before checking out.'
                        )
                    }
                )

            if item.quantity > product.stock_quantity:
                raise ValidationError(
                    {
                        'items': (
                            f'Insufficient stock for "{product.name}". '
                            f'Only {product.stock_quantity} unit(s) available.'
                        )
                    }
                )

            unit_price = Decimal(product.price).quantize(Decimal('0.01'))
            line_total = (unit_price * item.quantity).quantize(Decimal('0.01'))
            subtotal += line_total

            image_ref = ''
            if product.image:
                try:
                    image_ref = product.image.url
                except ValueError:
                    image_ref = product.image.name or ''

            product.stock_quantity -= item.quantity
            product.save(update_fields=['stock_quantity', 'updated_at'])

            order_items_to_create.append(
                OrderItem(
                    product=product,
                    product_name=product.name,
                    product_brand=product.brand or '',
                    product_image=image_ref,
                    unit_price=unit_price,
                    quantity=item.quantity,
                    line_total=line_total,
                )
            )

        subtotal = subtotal.quantize(Decimal('0.01'))
        shipping_cost = Decimal('0.00')
        tax_amount = Decimal('0.00')
        discount_amount = Decimal('0.00')
        total_amount = (
            subtotal + shipping_cost + tax_amount - discount_amount
        ).quantize(Decimal('0.01'))

        order_number = generate_order_number()
        while Order.objects.filter(order_number=order_number).exists():
            order_number = generate_order_number()

        order = Order.objects.create(
            order_number=order_number,
            user=user,
            idempotency_key=normalized_key,
            status=Order.Status.PENDING,
            payment_status=Order.PaymentStatus.PENDING,
            payment_method=payment_method,
            subtotal=subtotal,
            shipping_cost=shipping_cost,
            tax_amount=tax_amount,
            discount_amount=discount_amount,
            total_amount=total_amount,
            shipping_address=address_snapshot,
            source_address=source_address,
            stock_deducted=True,
            notes=(notes or '').strip(),
        )

        for order_item in order_items_to_create:
            order_item.order = order
        OrderItem.objects.bulk_create(order_items_to_create)

        # Clear cart only after order, snapshots, and stock deductions succeed.
        cart.items.all().delete()
        cart.save(update_fields=['updated_at'])

        refreshed = Order.objects.prefetch_related('items').get(pk=order.pk)
        return refreshed, True


def cancel_customer_order(order_id: int, user) -> Order:
    """Cancel an eligible customer order and restore reserved stock once."""
    with transaction.atomic():
        locked_order = (
            Order.objects.select_for_update()
            .filter(pk=order_id, user=user)
            .first()
        )
        if locked_order is None:
            raise LookupError('Order not found.')

        if locked_order.status not in CUSTOMER_CANCELLABLE_STATUSES:
            raise ValidationError(
                {
                    'status': (
                        f'Orders with status "{locked_order.status}" cannot be cancelled.'
                    )
                }
            )

        _restore_order_stock(locked_order)
        locked_order.status = Order.Status.CANCELLED
        locked_order.save(update_fields=['status', 'stock_deducted', 'updated_at'])
        return Order.objects.prefetch_related('items').get(pk=locked_order.pk)


def update_admin_order_status(order_id: int, new_status: str) -> Order:
    """Validate and apply an admin order status transition, restoring stock if cancelled."""
    with transaction.atomic():
        locked_order = (
            Order.objects.select_for_update()
            .filter(pk=order_id)
            .first()
        )
        if locked_order is None:
            raise LookupError('Order not found.')

        if locked_order.status == new_status:
            return Order.objects.prefetch_related('items').get(pk=locked_order.pk)

        allowed = ALLOWED_ADMIN_STATUS_TRANSITIONS.get(locked_order.status, set())
        if new_status not in allowed:
            raise ValidationError(
                {
                    'status': (
                        f'Cannot transition order from "{locked_order.status}" '
                        f'to "{new_status}".'
                    )
                }
            )

        if new_status == Order.Status.CANCELLED:
            _restore_order_stock(locked_order)

        locked_order.status = new_status
        locked_order.save(update_fields=['status', 'stock_deducted', 'updated_at'])
        return Order.objects.prefetch_related('items').get(pk=locked_order.pk)
