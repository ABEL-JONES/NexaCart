from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from products.models import Product

from .models import Cart, CartItem
from .serializers import (
    AddCartItemSerializer,
    CartSerializer,
    UpdateCartItemSerializer,
)


def _get_or_create_user_cart(user) -> Cart:
    cart, _ = Cart.objects.get_or_create(user=user)
    return (
        Cart.objects.prefetch_related('items__product__category')
        .get(pk=cart.pk)
    )


def _serialize_cart(cart: Cart, request) -> dict:
    refreshed = (
        Cart.objects.prefetch_related('items__product__category')
        .get(pk=cart.pk)
    )
    return CartSerializer(refreshed, context={'request': request}).data


class CartDetailView(APIView):
    """Retrieve (and auto-create if needed) the authenticated user's cart."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        cart = _get_or_create_user_cart(request.user)
        return Response(
            CartSerializer(cart, context={'request': request}).data,
            status=status.HTTP_200_OK,
        )


class CartItemCreateView(APIView):
    """Add a product to the authenticated user's cart or increment quantity."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = AddCartItemSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        product_id = serializer.validated_data['product_id']
        quantity = serializer.validated_data.get('quantity', 1)

        with transaction.atomic():
            cart, _ = Cart.objects.select_for_update().get_or_create(user=request.user)
            product = (
                Product.objects.select_for_update()
                .select_related('category')
                .filter(pk=product_id)
                .first()
            )

            if (
                product is None
                or not product.is_active
                or not product.category.is_active
            ):
                raise ValidationError(
                    {'product_id': 'Selected product does not exist or is unavailable.'}
                )

            if product.stock_quantity == 0:
                raise ValidationError(
                    {'quantity': f'"{product.name}" is currently out of stock.'}
                )

            existing_item = (
                CartItem.objects.select_for_update()
                .filter(cart=cart, product=product)
                .first()
            )
            current_qty = existing_item.quantity if existing_item else 0
            new_quantity = current_qty + quantity

            if new_quantity > product.stock_quantity:
                raise ValidationError(
                    {
                        'quantity': (
                            f'Cannot add {quantity} unit(s). Only '
                            f'{product.stock_quantity} unit(s) of "{product.name}" '
                            f'available in stock (you already have {current_qty} in cart).'
                        )
                    }
                )

            if existing_item:
                existing_item.quantity = new_quantity
                existing_item.save(update_fields=['quantity', 'updated_at'])
                http_status = status.HTTP_200_OK
            else:
                CartItem.objects.create(
                    cart=cart,
                    product=product,
                    quantity=new_quantity,
                )
                http_status = status.HTTP_201_CREATED

            cart.save(update_fields=['updated_at'])

        return Response(_serialize_cart(cart, request), status=http_status)


class CartItemUpdateDeleteView(APIView):
    """Update exact quantity or remove an item inside the authenticated user's cart."""

    permission_classes = [IsAuthenticated]

    def patch(self, request, item_id):
        serializer = UpdateCartItemSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        new_quantity = serializer.validated_data['quantity']

        with transaction.atomic():
            item = get_object_or_404(
                CartItem.objects.select_for_update().select_related('cart'),
                pk=item_id,
                cart__user=request.user,
            )
            product = (
                Product.objects.select_for_update()
                .select_related('category')
                .get(pk=item.product_id)
            )

            if not product.is_active or not product.category.is_active:
                raise ValidationError(
                    {
                        'product': (
                            f'"{product.name}" is currently unavailable and its '
                            'quantity cannot be updated.'
                        )
                    }
                )

            if product.stock_quantity == 0:
                raise ValidationError(
                    {'quantity': f'"{product.name}" is currently out of stock.'}
                )

            if new_quantity > product.stock_quantity:
                raise ValidationError(
                    {
                        'quantity': (
                            f'Only {product.stock_quantity} unit(s) of '
                            f'"{product.name}" available in stock.'
                        )
                    }
                )

            item.quantity = new_quantity
            item.save(update_fields=['quantity', 'updated_at'])
            item.cart.save(update_fields=['updated_at'])
            cart = item.cart

        return Response(_serialize_cart(cart, request), status=status.HTTP_200_OK)

    def delete(self, request, item_id):
        with transaction.atomic():
            item = get_object_or_404(
                CartItem.objects.select_related('cart'),
                pk=item_id,
                cart__user=request.user,
            )
            cart = item.cart
            item.delete()
            cart.save(update_fields=['updated_at'])

        return Response(_serialize_cart(cart, request), status=status.HTTP_200_OK)


class CartClearView(APIView):
    """Remove all items from the authenticated user's cart."""

    permission_classes = [IsAuthenticated]

    def delete(self, request):
        with transaction.atomic():
            cart, _ = Cart.objects.select_for_update().get_or_create(user=request.user)
            cart.items.all().delete()
            cart.save(update_fields=['updated_at'])

        return Response(_serialize_cart(cart, request), status=status.HTTP_200_OK)
