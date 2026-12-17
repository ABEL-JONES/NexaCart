from django.contrib import admin

from .models import Address, Order, OrderItem


class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0
    readonly_fields = (
        'product',
        'product_name',
        'product_brand',
        'product_image',
        'unit_price',
        'quantity',
        'line_total',
    )


@admin.register(Address)
class AddressAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'user',
        'full_name',
        'city',
        'state',
        'postal_code',
        'is_default',
        'updated_at',
    )
    list_filter = ('is_default', 'state', 'country')
    search_fields = ('user__username', 'full_name', 'city', 'postal_code')
    readonly_fields = ('created_at', 'updated_at')


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'order_number',
        'user',
        'status',
        'payment_status',
        'payment_method',
        'total_amount',
        'stock_deducted',
        'created_at',
    )
    list_filter = ('status', 'payment_status', 'payment_method', 'stock_deducted', 'created_at')
    search_fields = ('order_number', 'user__username', 'user__email')
    readonly_fields = ('order_number', 'shipping_address', 'created_at', 'updated_at')
    inlines = [OrderItemInline]


@admin.register(OrderItem)
class OrderItemAdmin(admin.ModelAdmin):
    list_display = ('id', 'order', 'product_name', 'unit_price', 'quantity', 'line_total')
    search_fields = ('order__order_number', 'product_name', 'product_brand')
