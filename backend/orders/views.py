from decimal import Decimal

from django.db.models import Count, Q, Sum
from django.db.models.functions import Coalesce
from django.http import Http404
from django.shortcuts import get_object_or_404
from rest_framework import mixins, status, viewsets
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.views import IsStaffOrSuperUser
from products.models import Category, Product
from products.views import LOW_STOCK_THRESHOLD

from .models import Address, Order
from .serializers import (
    AddressSerializer,
    AdminLowStockProductSerializer,
    AdminOrderDetailSerializer,
    AdminOrderListSerializer,
    AdminOrderStatusUpdateSerializer,
    OrderCreateSerializer,
    OrderDetailSerializer,
    OrderListSerializer,
)
from .services import (
    cancel_customer_order,
    create_user_address,
    delete_user_address,
    place_order_from_cart,
    update_admin_order_status,
    update_user_address,
)


class AddressViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """Manage saved delivery addresses strictly scoped to the authenticated user."""

    serializer_class = AddressSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ['get', 'post', 'patch', 'delete', 'head', 'options']

    def get_queryset(self):
        return Address.objects.filter(user=self.request.user)

    def perform_create(self, serializer):
        serializer.instance = create_user_address(
            self.request.user, serializer.validated_data
        )

    def perform_update(self, serializer):
        serializer.instance = update_user_address(
            self.get_object(), serializer.validated_data
        )

    def perform_destroy(self, instance):
        delete_user_address(instance)


class OrderListCreateView(APIView):
    """List the authenticated customer's orders or place a new order from Cart."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        orders = (
            Order.objects.filter(user=request.user)
            .select_related('user')
            .prefetch_related('items')
        )
        serializer = OrderListSerializer(orders, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def post(self, request):
        serializer = OrderCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        header_key = (request.headers.get('Idempotency-Key') or '').strip()
        body_key = (data.get('idempotency_key') or '').strip()
        idempotency_key = body_key or header_key or None

        if idempotency_key and len(idempotency_key) > 64:
            return Response(
                {'idempotency_key': 'Idempotency key must be 64 characters or fewer.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        order, created = place_order_from_cart(
            user=request.user,
            address_id=data.get('address_id'),
            shipping_address_data=data.get('shipping_address'),
            save_address=bool(data.get('save_address', False)),
            payment_method=data.get('payment_method', Order.PaymentMethod.COD),
            notes=data.get('notes', ''),
            idempotency_key=idempotency_key,
        )

        response_serializer = OrderDetailSerializer(
            order, context={'request': request}
        )
        return Response(
            response_serializer.data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class CustomerOrderDetailView(APIView):
    """Retrieve a single customer order using historical snapshots."""

    permission_classes = [IsAuthenticated]

    def get(self, request, order_id):
        order = get_object_or_404(
            Order.objects.select_related('user').prefetch_related('items'),
            pk=order_id,
            user=request.user,
        )
        serializer = OrderDetailSerializer(order, context={'request': request})
        return Response(serializer.data, status=status.HTTP_200_OK)


class CustomerOrderCancelView(APIView):
    """Allow authenticated customers to cancel their own PENDING or CONFIRMED orders."""

    permission_classes = [IsAuthenticated]

    def post(self, request, order_id):
        try:
            order = cancel_customer_order(order_id=order_id, user=request.user)
        except LookupError as exc:
            raise Http404(str(exc)) from exc

        serializer = OrderDetailSerializer(order, context={'request': request})
        return Response(serializer.data, status=status.HTTP_200_OK)


class AdminDashboardView(APIView):
    """Admin-only dashboard overview for catalog, revenue, low-stock, and recent orders."""

    permission_classes = [IsAuthenticated, IsStaffOrSuperUser]

    def get(self, request):
        product_stats = Product.objects.aggregate(
            total_products=Count('id'),
            active_products=Count(
                'id', filter=Q(is_active=True, category__is_active=True)
            ),
            inactive_products=Count(
                'id', filter=Q(is_active=False) | Q(category__is_active=False)
            ),
        )
        category_stats = Category.objects.aggregate(
            total_categories=Count('id'),
            active_categories=Count('id', filter=Q(is_active=True)),
            inactive_categories=Count('id', filter=Q(is_active=False)),
        )

        paid_filter = Q(payment_status=Order.PaymentStatus.PAID) & ~Q(
            status=Order.Status.CANCELLED
        )
        pending_payment_filter = Q(payment_status=Order.PaymentStatus.PENDING) & ~Q(
            status=Order.Status.CANCELLED
        )

        order_stats = Order.objects.aggregate(
            total_orders=Count('id'),
            pending_orders=Count('id', filter=Q(status=Order.Status.PENDING)),
            confirmed_orders=Count('id', filter=Q(status=Order.Status.CONFIRMED)),
            processing_orders=Count('id', filter=Q(status=Order.Status.PROCESSING)),
            shipped_orders=Count('id', filter=Q(status=Order.Status.SHIPPED)),
            delivered_orders=Count('id', filter=Q(status=Order.Status.DELIVERED)),
            cancelled_orders=Count('id', filter=Q(status=Order.Status.CANCELLED)),
            paid_orders_count=Count('id', filter=paid_filter),
            total_revenue=Coalesce(Sum('total_amount', filter=paid_filter), Decimal('0.00')),
            pending_payment_orders_count=Count('id', filter=pending_payment_filter),
            pending_payment_amount=Coalesce(
                Sum('total_amount', filter=pending_payment_filter),
                Decimal('0.00'),
            ),
        )

        low_stock_qs = (
            Product.objects.select_related('category')
            .filter(
                is_active=True,
                category__is_active=True,
                stock_quantity__lte=LOW_STOCK_THRESHOLD,
            )
            .order_by('stock_quantity', 'id')
        )
        low_stock_count = low_stock_qs.count()
        low_stock_serializer = AdminLowStockProductSerializer(
            low_stock_qs[:10],
            many=True,
            context={'request': request},
        )

        recent_orders_qs = (
            Order.objects.select_related('user').prefetch_related('items')[:5]
        )
        recent_orders_serializer = AdminOrderListSerializer(recent_orders_qs, many=True)

        total_revenue_str = f"{order_stats['total_revenue']:.2f}"
        pending_amount_str = f"{order_stats['pending_payment_amount']:.2f}"

        return Response(
            {
                'total_products': product_stats['total_products'],
                'active_products': product_stats['active_products'],
                'inactive_products': product_stats['inactive_products'],
                'total_categories': category_stats['total_categories'],
                'active_categories': category_stats['active_categories'],
                'inactive_categories': category_stats['inactive_categories'],
                'total_orders': order_stats['total_orders'],
                'pending_orders': order_stats['pending_orders'],
                'total_revenue': total_revenue_str,
                'low_stock_threshold': LOW_STOCK_THRESHOLD,
                'low_stock_count': low_stock_count,
                'low_stock_products': low_stock_serializer.data,
                'recent_orders': recent_orders_serializer.data,
                'sales_overview': {
                    'paid_orders_count': order_stats['paid_orders_count'],
                    'paid_revenue': total_revenue_str,
                    'pending_payment_orders_count': order_stats['pending_payment_orders_count'],
                    'pending_payment_amount': pending_amount_str,
                    'status_breakdown': {
                        Order.Status.PENDING: order_stats['pending_orders'],
                        Order.Status.CONFIRMED: order_stats['confirmed_orders'],
                        Order.Status.PROCESSING: order_stats['processing_orders'],
                        Order.Status.SHIPPED: order_stats['shipped_orders'],
                        Order.Status.DELIVERED: order_stats['delivered_orders'],
                        Order.Status.CANCELLED: order_stats['cancelled_orders'],
                    },
                },
            },
            status=status.HTTP_200_OK,
        )


class AdminOrderSummaryView(APIView):
    """Admin-only aggregate order statistics across all customer orders."""

    permission_classes = [IsAuthenticated, IsStaffOrSuperUser]

    def get(self, request):
        counts = Order.objects.aggregate(
            total_orders=Count('id'),
            pending_orders=Count('id', filter=Q(status=Order.Status.PENDING)),
            confirmed_orders=Count('id', filter=Q(status=Order.Status.CONFIRMED)),
            processing_orders=Count('id', filter=Q(status=Order.Status.PROCESSING)),
            shipped_orders=Count('id', filter=Q(status=Order.Status.SHIPPED)),
            delivered_orders=Count('id', filter=Q(status=Order.Status.DELIVERED)),
            cancelled_orders=Count('id', filter=Q(status=Order.Status.CANCELLED)),
        )
        return Response(counts, status=status.HTTP_200_OK)


class AdminOrderListView(APIView):
    """Admin-only listing of all customer orders with status and search filters."""

    permission_classes = [IsAuthenticated, IsStaffOrSuperUser]

    def get(self, request):
        queryset = Order.objects.select_related('user').prefetch_related('items')
        status_filter = (request.query_params.get('status') or '').strip().upper()
        if status_filter:
            valid_statuses = {choice[0] for choice in Order.Status.choices}
            if status_filter not in valid_statuses:
                return Response(
                    {'status': f'Invalid order status filter "{status_filter}".'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            queryset = queryset.filter(status=status_filter)

        search_query = (request.query_params.get('search') or '').strip()
        if search_query:
            queryset = queryset.filter(
                Q(order_number__icontains=search_query)
                | Q(user__username__icontains=search_query)
            )

        serializer = AdminOrderListSerializer(queryset, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class AdminOrderDetailView(APIView):
    """Admin-only retrieval of any customer order detail."""

    permission_classes = [IsAuthenticated, IsStaffOrSuperUser]

    def get(self, request, order_id):
        order = get_object_or_404(
            Order.objects.select_related('user').prefetch_related('items'),
            pk=order_id,
        )
        serializer = AdminOrderDetailSerializer(order, context={'request': request})
        return Response(serializer.data, status=status.HTTP_200_OK)


class AdminOrderStatusUpdateView(APIView):
    """Admin-only endpoint to transition order status safely."""

    permission_classes = [IsAuthenticated, IsStaffOrSuperUser]

    def patch(self, request, order_id):
        serializer = AdminOrderStatusUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            order = update_admin_order_status(
                order_id=order_id,
                new_status=serializer.validated_data['status'],
            )
        except LookupError as exc:
            raise Http404(str(exc)) from exc

        response_serializer = AdminOrderDetailSerializer(
            order, context={'request': request}
        )
        return Response(response_serializer.data, status=status.HTTP_200_OK)
