from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    AddressViewSet,
    AdminDashboardView,
    AdminOrderDetailView,
    AdminOrderListView,
    AdminOrderStatusUpdateView,
    AdminOrderSummaryView,
    CustomerOrderCancelView,
    CustomerOrderDetailView,
    OrderListCreateView,
)

app_name = 'orders'

router = DefaultRouter()
router.register('addresses', AddressViewSet, basename='address')

urlpatterns = [
    path('', include(router.urls)),
    path('orders/', OrderListCreateView.as_view(), name='order-list-create'),
    path('orders/admin/', AdminOrderListView.as_view(), name='admin-order-list'),
    path(
        'orders/admin/dashboard/',
        AdminDashboardView.as_view(),
        name='admin-dashboard',
    ),
    path(
        'orders/admin/summary/',
        AdminOrderSummaryView.as_view(),
        name='admin-order-summary',
    ),
    path(
        'orders/admin/<int:order_id>/',
        AdminOrderDetailView.as_view(),
        name='admin-order-detail',
    ),
    path(
        'orders/admin/<int:order_id>/status/',
        AdminOrderStatusUpdateView.as_view(),
        name='admin-order-status',
    ),
    path(
        'orders/<int:order_id>/',
        CustomerOrderDetailView.as_view(),
        name='order-detail',
    ),
    path(
        'orders/<int:order_id>/cancel/',
        CustomerOrderCancelView.as_view(),
        name='order-cancel',
    ),
]
