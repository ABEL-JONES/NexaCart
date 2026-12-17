from django.urls import path

from .views import (
    CartClearView,
    CartDetailView,
    CartItemCreateView,
    CartItemUpdateDeleteView,
)

app_name = 'cart'

urlpatterns = [
    path('', CartDetailView.as_view(), name='cart-detail'),
    path('items/', CartItemCreateView.as_view(), name='cart-item-create'),
    path(
        'items/<int:item_id>/',
        CartItemUpdateDeleteView.as_view(),
        name='cart-item-detail',
    ),
    path('clear/', CartClearView.as_view(), name='cart-clear'),
]
