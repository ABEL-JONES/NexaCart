from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal

from django.contrib.auth.models import User
from django.db import close_old_connections
from django.db.models import ProtectedError
from django.test import TransactionTestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from cart.models import Cart, CartItem
from products.models import Category, Product

from .models import Address, Order, OrderItem


class OrdersAndAddressesAPITests(APITestCase):
    """Tests for Phase 7.4.5 Address Management, Atomic Checkout, Orders, and Admin APIs."""

    def setUp(self):
        self.addresses_url = reverse('orders:address-list')
        self.orders_url = reverse('orders:order-list-create')
        self.admin_orders_url = reverse('orders:admin-order-list')
        self.admin_summary_url = reverse('orders:admin-order-summary')
        self.admin_dashboard_url = reverse('orders:admin-dashboard')

        self.customer_a = User.objects.create_user(
            username='order_alice',
            email='alice@example.com',
            password='StrongPassword!123',
        )
        self.customer_b = User.objects.create_user(
            username='order_bob',
            email='bob@example.com',
            password='StrongPassword!123',
        )
        self.staff_user = User.objects.create_user(
            username='order_admin',
            email='admin@example.com',
            password='StrongPassword!123',
            is_staff=True,
        )

        self.active_cat = Category.objects.create(name='Laptops')
        self.inactive_cat = Category.objects.create(name='Discontinued', is_active=False)

        self.laptop = Product.objects.create(
            name='HP Pavilion 15',
            description='Everyday productivity laptop.',
            category=self.active_cat,
            brand='HP',
            price=Decimal('54999.50'),
            original_price=Decimal('60000.00'),
            stock_quantity=5,
        )
        self.mouse = Product.objects.create(
            name='Logitech Mouse',
            description='Wireless mouse.',
            category=self.active_cat,
            brand='Logitech',
            price=Decimal('1250.25'),
            stock_quantity=10,
        )
        self.inactive_product = Product.objects.create(
            name='Legacy Tablet',
            description='Inactive',
            category=self.active_cat,
            brand='OldBrand',
            price=Decimal('9000.00'),
            stock_quantity=4,
            is_active=False,
        )
        self.inactive_cat_product = Product.objects.create(
            name='Archived Monitor',
            description='Inactive category',
            category=self.inactive_cat,
            brand='OldBrand',
            price=Decimal('12000.00'),
            stock_quantity=3,
            is_active=True,
        )

    def _address_detail_url(self, pk: int) -> str:
        return reverse('orders:address-detail', args=[pk])

    def _order_detail_url(self, pk: int) -> str:
        return reverse('orders:order-detail', args=[pk])

    def _order_cancel_url(self, pk: int) -> str:
        return reverse('orders:order-cancel', args=[pk])

    def _admin_order_detail_url(self, pk: int) -> str:
        return reverse('orders:admin-order-detail', args=[pk])

    def _admin_order_status_url(self, pk: int) -> str:
        return reverse('orders:admin-order-status', args=[pk])

    def _sample_address_payload(self, **overrides):
        base = {
            'full_name': 'Alice Smith',
            'phone_number': '9876543210',
            'address_line_1': '123 MG Road',
            'address_line_2': 'Suite 4B',
            'city': 'Bengaluru',
            'state': 'Karnataka',
            'postal_code': '560001',
            'country': 'India',
        }
        base.update(overrides)
        return base

    def _add_to_cart(self, user, product, quantity=1):
        cart, _ = Cart.objects.get_or_create(user=user)
        item, _ = CartItem.objects.get_or_create(
            cart=cart, product=product, defaults={'quantity': quantity}
        )
        if item.quantity != quantity:
            item.quantity = quantity
            item.save(update_fields=['quantity'])
        return cart

    def test_authentication_required_for_all_address_order_and_admin_endpoints(self):
        self.assertEqual(
            self.client.get(self.addresses_url).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            self.client.post(
                self.addresses_url, self._sample_address_payload(), format='json'
            ).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            self.client.get(self.orders_url).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            self.client.post(
                self.orders_url, {'address_id': 1}, format='json'
            ).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            self.client.get(self._order_detail_url(1)).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            self.client.post(self._order_cancel_url(1)).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            self.client.get(self.admin_orders_url).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

    def test_address_crud_default_promotion_and_ownership_isolation(self):
        self.client.force_authenticate(user=self.customer_a)

        # First address automatically becomes default even if is_default=False
        res1 = self.client.post(
            self.addresses_url,
            self._sample_address_payload(is_default=False),
            format='json',
        )
        self.assertEqual(res1.status_code, status.HTTP_201_CREATED)
        self.assertTrue(res1.data['is_default'])
        addr1_id = res1.data['id']

        # Second address created as default unsets first default
        res2 = self.client.post(
            self.addresses_url,
            self._sample_address_payload(
                address_line_1='456 Indiranagar', is_default=True
            ),
            format='json',
        )
        self.assertEqual(res2.status_code, status.HTTP_201_CREATED)
        self.assertTrue(res2.data['is_default'])
        addr2_id = res2.data['id']
        self.assertFalse(Address.objects.get(pk=addr1_id).is_default)

        # PATCH switch default back to addr1
        patch_res = self.client.patch(
            self._address_detail_url(addr1_id), {'is_default': True}, format='json'
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertTrue(Address.objects.get(pk=addr1_id).is_default)
        self.assertFalse(Address.objects.get(pk=addr2_id).is_default)

        # Customer B cannot read, update, or delete Customer A's address
        self.client.force_authenticate(user=self.customer_b)
        self.assertEqual(
            self.client.get(self._address_detail_url(addr1_id)).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.patch(
                self._address_detail_url(addr1_id),
                {'city': 'Mumbai'},
                format='json',
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.delete(self._address_detail_url(addr1_id)).status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # Deleting Customer A's default address promotes addr2
        self.client.force_authenticate(user=self.customer_a)
        del_res = self.client.delete(self._address_detail_url(addr1_id))
        self.assertEqual(del_res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertTrue(Address.objects.get(pk=addr2_id).is_default)

    def test_checkout_with_saved_address_snapshots_stock_decrement_and_cart_clear(self):
        self.client.force_authenticate(user=self.customer_a)
        addr = Address.objects.create(
            user=self.customer_a, **self._sample_address_payload(), is_default=True
        )
        self._add_to_cart(self.customer_a, self.laptop, quantity=2)
        self._add_to_cart(self.customer_a, self.mouse, quantity=1)

        # Attempt to spoof prices/totals from client must be ignored
        res = self.client.post(
            self.orders_url,
            {
                'address_id': addr.id,
                'payment_method': 'COD',
                'notes': 'Ring bell twice',
                'subtotal': '1.00',
                'total_amount': '1.00',
                'discount_amount': '50000.00',
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        data = res.data
        self.assertTrue(data['order_number'].startswith('NXC-'))
        self.assertEqual(data['status'], Order.Status.PENDING)
        self.assertEqual(data['payment_status'], Order.PaymentStatus.PENDING)
        self.assertEqual(data['payment_method'], Order.PaymentMethod.COD)
        # 2 * 54999.50 + 1 * 1250.25 = 109999.00 + 1250.25 = 111249.25
        self.assertEqual(data['subtotal'], '111249.25')
        self.assertEqual(data['shipping_cost'], '0.00')
        self.assertEqual(data['tax_amount'], '0.00')
        self.assertEqual(data['discount_amount'], '0.00')
        self.assertEqual(data['total_amount'], '111249.25')
        self.assertEqual(data['total_items'], 3)
        self.assertEqual(data['shipping_address']['address_line_1'], '123 MG Road')
        self.assertEqual(len(data['items']), 2)

        # Stock decremented and cart cleared
        self.laptop.refresh_from_db()
        self.mouse.refresh_from_db()
        self.assertEqual(self.laptop.stock_quantity, 3)
        self.assertEqual(self.mouse.stock_quantity, 9)
        self.assertEqual(CartItem.objects.filter(cart__user=self.customer_a).count(), 0)

        # Historical immutability: mutate & delete source Address and Product
        addr.address_line_1 = '999 Changed Street'
        addr.save()
        addr.delete()

        laptop_id = self.laptop.id
        self.laptop.name = 'Renamed HP Laptop'
        self.laptop.price = Decimal('99999.00')
        self.laptop.brand = 'NewBrand'
        self.laptop.save()
        Product.objects.filter(pk=laptop_id).delete()

        detail_res = self.client.get(self._order_detail_url(data['id']))
        self.assertEqual(detail_res.status_code, status.HTTP_200_OK)
        self.assertEqual(
            detail_res.data['shipping_address']['address_line_1'], '123 MG Road'
        )
        laptop_snapshot = next(
            i for i in detail_res.data['items'] if i['product_name'] == 'HP Pavilion 15'
        )
        self.assertIsNone(laptop_snapshot['product'])
        self.assertEqual(laptop_snapshot['product_brand'], 'HP')
        self.assertEqual(laptop_snapshot['unit_price'], '54999.50')
        self.assertEqual(laptop_snapshot['line_total'], '109999.00')

        # Order.user uses PROTECT so deleting customer with orders is prevented
        with self.assertRaises(ProtectedError):
            self.customer_a.delete()

    def test_checkout_with_inline_address_and_optional_save(self):
        self.client.force_authenticate(user=self.customer_a)
        self._add_to_cart(self.customer_a, self.mouse, quantity=2)

        res = self.client.post(
            self.orders_url,
            {
                'shipping_address': self._sample_address_payload(
                    full_name='Inline User', address_line_1='77 Brigade Rd'
                ),
                'save_address': True,
                'payment_method': 'COD',
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['shipping_address']['address_line_1'], '77 Brigade Rd')
        self.assertEqual(Address.objects.filter(user=self.customer_a).count(), 1)
        self.assertTrue(Address.objects.get(user=self.customer_a).is_default)

    def test_checkout_rejects_empty_unavailable_or_overstock_cart_and_preserves_cart(self):
        self.client.force_authenticate(user=self.customer_a)

        # Empty cart rejected
        empty_res = self.client.post(
            self.orders_url,
            {'shipping_address': self._sample_address_payload()},
            format='json',
        )
        self.assertEqual(empty_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Using Customer B's saved address rejected
        bob_addr = Address.objects.create(
            user=self.customer_b, **self._sample_address_payload(full_name='Bob')
        )
        self._add_to_cart(self.customer_a, self.laptop, quantity=2)
        wrong_addr_res = self.client.post(
            self.orders_url, {'address_id': bob_addr.id}, format='json'
        )
        self.assertEqual(wrong_addr_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(CartItem.objects.filter(cart__user=self.customer_a).count(), 1)

        # Stock drops below cart quantity -> fails & preserves cart + stock
        self.laptop.stock_quantity = 1
        self.laptop.save(update_fields=['stock_quantity'])
        over_res = self.client.post(
            self.orders_url,
            {'shipping_address': self._sample_address_payload()},
            format='json',
        )
        self.assertEqual(over_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(CartItem.objects.filter(cart__user=self.customer_a).count(), 1)
        self.laptop.refresh_from_db()
        self.assertEqual(self.laptop.stock_quantity, 1)

        # Inactive product & inactive category in cart -> fails & preserves cart
        self.laptop.stock_quantity = 5
        self.laptop.save(update_fields=['stock_quantity'])
        self._add_to_cart(self.customer_a, self.inactive_product, quantity=1)
        inactive_res = self.client.post(
            self.orders_url,
            {'shipping_address': self._sample_address_payload()},
            format='json',
        )
        self.assertEqual(inactive_res.status_code, status.HTTP_400_BAD_REQUEST)
        # Valid laptop stock must remain rolled back (still 5)
        self.laptop.refresh_from_db()
        self.assertEqual(self.laptop.stock_quantity, 5)
        self.assertEqual(CartItem.objects.filter(cart__user=self.customer_a).count(), 2)

        CartItem.objects.filter(cart__user=self.customer_a, product=self.inactive_product).delete()
        self._add_to_cart(self.customer_a, self.inactive_cat_product, quantity=1)
        cat_res = self.client.post(
            self.orders_url,
            {'shipping_address': self._sample_address_payload()},
            format='json',
        )
        self.assertEqual(cat_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.laptop.refresh_from_db()
        self.assertEqual(self.laptop.stock_quantity, 5)

    def test_duplicate_checkout_idempotency_protection(self):
        self.client.force_authenticate(user=self.customer_a)
        self._add_to_cart(self.customer_a, self.laptop, quantity=2)

        idem_key = 'checkout-attempt-uuid-001'
        res1 = self.client.post(
            self.orders_url,
            {
                'shipping_address': self._sample_address_payload(),
                'idempotency_key': idem_key,
            },
            format='json',
        )
        self.assertEqual(res1.status_code, status.HTTP_201_CREATED)
        order_id = res1.data['id']

        # Replaying same key returns original order (200) without duplicate or second stock deduction
        res2 = self.client.post(
            self.orders_url,
            {
                'shipping_address': self._sample_address_payload(),
                'idempotency_key': idem_key,
            },
            format='json',
        )
        self.assertEqual(res2.status_code, status.HTTP_200_OK)
        self.assertEqual(res2.data['id'], order_id)
        self.assertEqual(Order.objects.filter(user=self.customer_a).count(), 1)
        self.laptop.refresh_from_db()
        self.assertEqual(self.laptop.stock_quantity, 3)

    def test_customer_order_ownership_cancellation_and_idempotent_stock_restore(self):
        self.client.force_authenticate(user=self.customer_a)
        self._add_to_cart(self.customer_a, self.laptop, quantity=2)

        create_res = self.client.post(
            self.orders_url,
            {'shipping_address': self._sample_address_payload()},
            format='json',
        )
        order_id = create_res.data['id']
        self.laptop.refresh_from_db()
        self.assertEqual(self.laptop.stock_quantity, 3)

        # Customer B cannot list, inspect, or cancel Customer A's order
        self.client.force_authenticate(user=self.customer_b)
        self.assertEqual(self.client.get(self.orders_url).data, [])
        self.assertEqual(
            self.client.get(self._order_detail_url(order_id)).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.post(self._order_cancel_url(order_id)).status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # Customer A cancels own PENDING order -> stock restored once
        self.client.force_authenticate(user=self.customer_a)
        cancel_res = self.client.post(self._order_cancel_url(order_id))
        self.assertEqual(cancel_res.status_code, status.HTTP_200_OK)
        self.assertEqual(cancel_res.data['status'], Order.Status.CANCELLED)

        order = Order.objects.get(pk=order_id)
        self.assertFalse(order.stock_deducted)
        self.laptop.refresh_from_db()
        self.assertEqual(self.laptop.stock_quantity, 5)

        # Repeated cancellation attempt is rejected and does NOT double-restore stock
        repeat_cancel = self.client.post(self._order_cancel_url(order_id))
        self.assertEqual(repeat_cancel.status_code, status.HTTP_400_BAD_REQUEST)
        self.laptop.refresh_from_db()
        self.assertEqual(self.laptop.stock_quantity, 5)

    def test_admin_permissions_status_transitions_and_admin_cancellation(self):
        self.client.force_authenticate(user=self.customer_a)
        self._add_to_cart(self.customer_a, self.mouse, quantity=3)
        o1 = self.client.post(
            self.orders_url,
            {'shipping_address': self._sample_address_payload()},
            format='json',
        ).data['id']

        self._add_to_cart(self.customer_a, self.laptop, quantity=2)
        o2 = self.client.post(
            self.orders_url,
            {'shipping_address': self._sample_address_payload()},
            format='json',
        ).data['id']

        # Ordinary customer cannot access admin order endpoints
        self.assertEqual(
            self.client.get(self.admin_orders_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.patch(
                self._admin_order_status_url(o1), {'status': 'CONFIRMED'}, format='json'
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Staff lists all orders + filters by status
        self.client.force_authenticate(user=self.staff_user)
        list_res = self.client.get(self.admin_orders_url)
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(list_res.data), 2)

        detail_res = self.client.get(self._admin_order_detail_url(o1))
        self.assertEqual(detail_res.status_code, status.HTTP_200_OK)
        self.assertEqual(detail_res.data['customer_username'], 'order_alice')

        # Valid transitions: PENDING -> CONFIRMED -> PROCESSING -> SHIPPED -> DELIVERED
        for next_status in ('CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED'):
            step_res = self.client.patch(
                self._admin_order_status_url(o1),
                {'status': next_status},
                format='json',
            )
            self.assertEqual(step_res.status_code, status.HTTP_200_OK)
            self.assertEqual(step_res.data['status'], next_status)

        # Cannot transition out of terminal DELIVERED state
        bad_res = self.client.patch(
            self._admin_order_status_url(o1), {'status': 'CANCELLED'}, format='json'
        )
        self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Customer cannot cancel SHIPPED/DELIVERED order
        self.client.force_authenticate(user=self.customer_a)
        self.assertEqual(
            self.client.post(self._order_cancel_url(o1)).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Admin cancelling o2 restores laptop stock from 3 back to 5
        self.client.force_authenticate(user=self.staff_user)
        admin_cancel = self.client.patch(
            self._admin_order_status_url(o2), {'status': 'CANCELLED'}, format='json'
        )
        self.assertEqual(admin_cancel.status_code, status.HTTP_200_OK)
        self.laptop.refresh_from_db()
        self.assertEqual(self.laptop.stock_quantity, 5)
        self.assertFalse(Order.objects.get(pk=o2).stock_deducted)

        filtered = self.client.get(self.admin_orders_url, {'status': 'DELIVERED'})
        self.assertEqual(len(filtered.data), 1)
        self.assertEqual(filtered.data[0]['id'], o1)

    def test_admin_summary_search_allowed_transitions_and_customer_email_isolation(self):
        # Unauthenticated and customer access to summary are blocked
        self.assertEqual(
            self.client.get(self.admin_summary_url).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.client.force_authenticate(user=self.customer_a)
        self.assertEqual(
            self.client.get(self.admin_summary_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Staff summary with no orders returns zeroes
        self.client.force_authenticate(user=self.staff_user)
        empty_summary = self.client.get(self.admin_summary_url)
        self.assertEqual(empty_summary.status_code, status.HTTP_200_OK)
        self.assertEqual(
            empty_summary.data,
            {
                'total_orders': 0,
                'pending_orders': 0,
                'confirmed_orders': 0,
                'processing_orders': 0,
                'shipped_orders': 0,
                'delivered_orders': 0,
                'cancelled_orders': 0,
            },
        )

        # Create orders for Customer A and Customer B
        self.client.force_authenticate(user=self.customer_a)
        self._add_to_cart(self.customer_a, self.mouse, quantity=1)
        alice_create = self.client.post(
            self.orders_url,
            {'shipping_address': self._sample_address_payload()},
            format='json',
        )
        self.assertEqual(alice_create.status_code, status.HTTP_201_CREATED)
        self.assertNotIn('customer_email', alice_create.data)
        self.assertNotIn('allowed_transitions', alice_create.data)
        alice_order_id = alice_create.data['id']
        alice_order_number = alice_create.data['order_number']

        alice_list = self.client.get(self.orders_url)
        self.assertNotIn('customer_email', alice_list.data[0])
        alice_detail = self.client.get(self._order_detail_url(alice_order_id))
        self.assertNotIn('customer_email', alice_detail.data)
        self.assertNotIn('allowed_transitions', alice_detail.data)

        self.client.force_authenticate(user=self.customer_b)
        self._add_to_cart(self.customer_b, self.mouse, quantity=1)
        bob_order_id = self.client.post(
            self.orders_url,
            {'shipping_address': self._sample_address_payload(full_name='Bob Jones')},
            format='json',
        ).data['id']

        self.client.force_authenticate(user=self.customer_a)
        self._add_to_cart(self.customer_a, self.mouse, quantity=1)
        alice_second_id = self.client.post(
            self.orders_url,
            {'shipping_address': self._sample_address_payload()},
            format='json',
        ).data['id']

        # Advance statuses with staff account
        self.client.force_authenticate(user=self.staff_user)
        detail_pending = self.client.get(self._admin_order_detail_url(alice_order_id))
        self.assertEqual(detail_pending.status_code, status.HTTP_200_OK)
        self.assertEqual(detail_pending.data['customer_email'], 'alice@example.com')
        self.assertEqual(
            detail_pending.data['allowed_transitions'],
            ['CONFIRMED', 'PROCESSING', 'CANCELLED'],
        )

        shipped_res = self.client.patch(
            self._admin_order_status_url(alice_order_id),
            {'status': 'PROCESSING'},
            format='json',
        )
        self.assertEqual(
            shipped_res.data['allowed_transitions'],
            ['SHIPPED', 'DELIVERED', 'CANCELLED'],
        )
        shipped_res = self.client.patch(
            self._admin_order_status_url(alice_order_id),
            {'status': 'SHIPPED'},
            format='json',
        )
        self.assertEqual(shipped_res.data['allowed_transitions'], ['DELIVERED'])

        self.client.patch(
            self._admin_order_status_url(bob_order_id),
            {'status': 'CANCELLED'},
            format='json',
        )

        # Summary reflects all statuses accurately
        summary_res = self.client.get(self.admin_summary_url)
        self.assertEqual(summary_res.status_code, status.HTTP_200_OK)
        self.assertEqual(
            summary_res.data,
            {
                'total_orders': 3,
                'pending_orders': 1,
                'confirmed_orders': 0,
                'processing_orders': 0,
                'shipped_orders': 1,
                'delivered_orders': 0,
                'cancelled_orders': 1,
            },
        )

        # Admin list includes customer_email and supports username search + status filter
        by_user = self.client.get(self.admin_orders_url, {'search': 'ALICE'})
        self.assertEqual(by_user.status_code, status.HTTP_200_OK)
        self.assertEqual(len(by_user.data), 2)
        self.assertEqual(by_user.data[0]['customer_email'], 'alice@example.com')

        by_order_num = self.client.get(
            self.admin_orders_url, {'search': alice_order_number}
        )
        self.assertEqual(len(by_order_num.data), 1)
        self.assertEqual(by_order_num.data[0]['id'], alice_order_id)

        combined = self.client.get(
            self.admin_orders_url, {'search': 'alice', 'status': 'PENDING'}
        )
        self.assertEqual(len(combined.data), 1)
        self.assertEqual(combined.data[0]['id'], alice_second_id)

        # Terminal CANCELLED order exposes empty allowed_transitions
        cancelled_detail = self.client.get(self._admin_order_detail_url(bob_order_id))
        self.assertEqual(cancelled_detail.data['customer_email'], 'bob@example.com')
        self.assertEqual(cancelled_detail.data['allowed_transitions'], [])

    def test_admin_dashboard_stats_paid_revenue_and_low_stock(self):
        # Permission checks
        self.assertEqual(
            self.client.get(self.admin_dashboard_url).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.client.force_authenticate(user=self.customer_a)
        self.assertEqual(
            self.client.get(self.admin_dashboard_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Create an active low-stock product (stock <= 5) and reduce laptop to low stock too
        low_item = Product.objects.create(
            name='USB-C Cable',
            description='Braided cable.',
            category=self.active_cat,
            brand='Anker',
            price=Decimal('499.00'),
            stock_quantity=2,
            is_active=True,
        )

        # Place two COD orders (default payment_status=PENDING) and one PAID order
        self.client.force_authenticate(user=self.customer_a)
        self._add_to_cart(self.customer_a, self.laptop, quantity=2)  # laptop stock -> 3 (<= 5)
        cod_pending_id = self.client.post(
            self.orders_url,
            {'shipping_address': self._sample_address_payload()},
            format='json',
        ).data['id']

        self._add_to_cart(self.customer_a, self.mouse, quantity=1)
        paid_order_id = self.client.post(
            self.orders_url,
            {'shipping_address': self._sample_address_payload()},
            format='json',
        ).data['id']

        self._add_to_cart(self.customer_b, self.mouse, quantity=2)
        self.client.force_authenticate(user=self.customer_b)
        cancelled_paid_id = self.client.post(
            self.orders_url,
            {'shipping_address': self._sample_address_payload(full_name='Bob')},
            format='json',
        ).data['id']

        # Mark second order PAID; mark third order PAID+CANCELLED (must NOT count in revenue)
        Order.objects.filter(pk=paid_order_id).update(
            status=Order.Status.DELIVERED,
            payment_status=Order.PaymentStatus.PAID,
        )
        Order.objects.filter(pk=cancelled_paid_id).update(
            status=Order.Status.CANCELLED,
            payment_status=Order.PaymentStatus.PAID,
        )

        self.client.force_authenticate(user=self.staff_user)
        res = self.client.get(self.admin_dashboard_url)
        self.assertEqual(res.status_code, status.HTTP_200_OK)

        # setUp created: laptop (active, active_cat), mouse (active, active_cat),
        # inactive_product (inactive, active_cat), inactive_cat_product (is_active=True,
        # inactive_cat), plus low_item (active, active_cat) = 5 products total.
        # Only products where BOTH Product.is_active and Category.is_active are True count as active.
        self.assertEqual(res.data['total_products'], 5)
        self.assertEqual(res.data['active_products'], 3)
        self.assertEqual(res.data['inactive_products'], 2)
        self.assertEqual(res.data['total_categories'], 2)
        self.assertEqual(res.data['active_categories'], 1)
        self.assertEqual(res.data['inactive_categories'], 1)

        # Revenue strictly counts paid, non-cancelled orders (mouse 1250.25),
        # NOT pending COD laptop order (109999.00) and NOT cancelled order.
        self.assertEqual(res.data['total_orders'], 3)
        self.assertEqual(res.data['pending_orders'], 1)
        self.assertEqual(res.data['total_revenue'], '1250.25')

        sales = res.data['sales_overview']
        self.assertEqual(sales['paid_orders_count'], 1)
        self.assertEqual(sales['paid_revenue'], '1250.25')
        self.assertEqual(sales['pending_payment_orders_count'], 1)
        self.assertEqual(sales['pending_payment_amount'], '109999.00')
        self.assertEqual(sales['status_breakdown']['PENDING'], 1)
        self.assertEqual(sales['status_breakdown']['DELIVERED'], 1)
        self.assertEqual(sales['status_breakdown']['CANCELLED'], 1)

        # Low-stock customer-available active items: low_item (2), laptop (3);
        # inactive_product (stock 4, is_active=False) AND inactive_cat_product
        # (stock 3, category.is_active=False) are both excluded.
        low_ids = [item['id'] for item in res.data['low_stock_products']]
        self.assertEqual(low_ids, [low_item.id, self.laptop.id])
        self.assertNotIn(self.inactive_product.id, low_ids)
        self.assertNotIn(self.inactive_cat_product.id, low_ids)
        self.assertEqual(res.data['low_stock_count'], 2)

        # Recent orders returned newest first
        self.assertEqual(len(res.data['recent_orders']), 3)
        self.assertEqual(res.data['recent_orders'][0]['id'], cancelled_paid_id)
        self.assertEqual(res.data['recent_orders'][2]['id'], cod_pending_id)


class ConcurrentOrderStockTests(TransactionTestCase):
    """Verify database row locking prevents overselling under concurrent checkout attempts."""

    def test_concurrent_checkouts_cannot_oversell_last_unit(self):
        user_a = User.objects.create_user(
            username='race_a', email='race_a@example.com', password='StrongPassword!123'
        )
        user_b = User.objects.create_user(
            username='race_b', email='race_b@example.com', password='StrongPassword!123'
        )
        cat = Category.objects.create(name='RaceCategory')
        scarce_product = Product.objects.create(
            name='Limited Edition Item',
            description='Only one in stock',
            category=cat,
            brand='Nexa',
            price=Decimal('1000.00'),
            stock_quantity=1,
        )

        for user in (user_a, user_b):
            cart = Cart.objects.create(user=user)
            CartItem.objects.create(cart=cart, product=scarce_product, quantity=1)

        url = reverse('orders:order-list-create')
        addr_payload = {
            'full_name': 'Race Tester',
            'phone_number': '9876543210',
            'address_line_1': '10 Race Road',
            'city': 'Bengaluru',
            'state': 'Karnataka',
            'postal_code': '560001',
            'country': 'India',
        }

        def submit_order(user):
            close_old_connections()
            client = APIClient()
            client.force_authenticate(user=user)
            try:
                res = client.post(url, {'shipping_address': addr_payload}, format='json')
                return res.status_code
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as executor:
            statuses = list(executor.map(submit_order, [user_a, user_b]))

        self.assertEqual(
            sorted(statuses),
            [status.HTTP_201_CREATED, status.HTTP_400_BAD_REQUEST],
        )
        scarce_product.refresh_from_db()
        self.assertEqual(scarce_product.stock_quantity, 0)
        self.assertEqual(Order.objects.count(), 1)
