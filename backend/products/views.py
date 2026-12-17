from decimal import Decimal, InvalidOperation

from django.db.models import Count, ProtectedError
from rest_framework import filters, status, viewsets
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import BasePermission, SAFE_METHODS
from rest_framework.response import Response

from .models import Category, Product
from .serializers import (
    CategorySerializer,
    ProductListSerializer,
    ProductSerializer,
)

LOW_STOCK_THRESHOLD = 5


def _is_admin_user(user):
    return bool(user and user.is_authenticated and (user.is_staff or user.is_superuser))


def _parse_decimal_param(raw_value, param_name):
    try:
        return Decimal(raw_value)
    except (InvalidOperation, TypeError):
        raise ValidationError({param_name: f'Invalid numeric value for {param_name}.'})


def _parse_bool_param(raw_value, param_name):
    normalized = str(raw_value).strip().lower()
    if normalized in {'true', '1', 'yes'}:
        return True
    if normalized in {'false', '0', 'no'}:
        return False
    raise ValidationError({param_name: f'Invalid boolean value for {param_name}.'})


class IsAdminOrReadOnly(BasePermission):
    """Allow read-only access to anyone; restrict write operations to admins."""

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        return _is_admin_user(request.user)


class CategoryViewSet(viewsets.ModelViewSet):
    """API endpoints for viewing and managing product categories."""

    serializer_class = CategorySerializer
    permission_classes = [IsAdminOrReadOnly]
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['name', 'description']
    ordering_fields = ['name', 'created_at', 'product_count']
    ordering = ['name']

    def get_queryset(self):
        queryset = Category.objects.annotate(product_count=Count('products'))
        if not _is_admin_user(self.request.user):
            return queryset.filter(is_active=True)

        is_active_param = self.request.query_params.get('is_active')
        if is_active_param is not None and is_active_param != '':
            queryset = queryset.filter(
                is_active=_parse_bool_param(is_active_param, 'is_active')
            )
        return queryset

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        dependent_count = instance.products.count()
        if dependent_count > 0:
            return Response(
                {
                    'detail': (
                        f'Cannot delete category "{instance.name}" because '
                        f'{dependent_count} product(s) still depend on it. '
                        'Reassign or delete those products first.'
                    ),
                    'product_count': dependent_count,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            return super().destroy(request, *args, **kwargs)
        except ProtectedError:
            return Response(
                {
                    'detail': (
                        f'Cannot delete category "{instance.name}" because '
                        'products still reference it.'
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )


class ProductViewSet(viewsets.ModelViewSet):
    """API endpoints for browsing, searching, filtering, and managing products."""

    permission_classes = [IsAdminOrReadOnly]
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['name', 'brand']
    ordering_fields = ['price', 'created_at', 'name', 'stock_quantity']
    ordering = ['-created_at']

    def get_serializer_class(self):
        if self.action == 'list':
            return ProductListSerializer
        return ProductSerializer

    def get_queryset(self):
        queryset = Product.objects.select_related('category')
        is_admin = _is_admin_user(self.request.user)
        if not is_admin:
            queryset = queryset.filter(is_active=True, category__is_active=True)

        params = self.request.query_params
        category_id = params.get('category')
        brand = params.get('brand')
        min_price = params.get('min_price')
        max_price = params.get('max_price')

        if is_admin:
            is_active_param = params.get('is_active')
            if is_active_param is not None and is_active_param != '':
                queryset = queryset.filter(
                    is_active=_parse_bool_param(is_active_param, 'is_active')
                )

            low_stock_param = params.get('low_stock')
            if low_stock_param is not None and low_stock_param != '':
                if _parse_bool_param(low_stock_param, 'low_stock'):
                    queryset = queryset.filter(stock_quantity__lte=LOW_STOCK_THRESHOLD)

        if category_id:
            if not category_id.isdigit():
                raise ValidationError({'category': 'Category filter must be an integer ID.'})
            queryset = queryset.filter(category_id=int(category_id))

        if brand:
            queryset = queryset.filter(brand__iexact=brand.strip())

        if min_price:
            queryset = queryset.filter(price__gte=_parse_decimal_param(min_price, 'min_price'))

        if max_price:
            queryset = queryset.filter(price__lte=_parse_decimal_param(max_price, 'max_price'))

        return queryset
