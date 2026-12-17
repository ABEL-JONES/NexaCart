from decimal import Decimal

from django.contrib.auth.models import User
from django.db import IntegrityError
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from products.models import Category, Product

from .models import Cart, CartItem


class ShoppingCartAPITests(APITestCase):
    """Comprehensive tests for Shopping Cart models, APIs, stock/price rules, and isolation."""

    def setUp(self):
        self.cart_url = reverse('cart:cart-detail')
        self.add_item_url = reverse('cart:cart-item-create')
        self.clear_cart_url = reverse('cart:cart-clear')

        self.user_a = User.objects.create_user(
            username='cart_alice',
            email='alice@example.com',
            password='StrongPassword!123',
        )
        self.user_b = User.objects.create_user(
            username='cart_bob',
            email='bob@example.com',
            password='StrongPassword!123',
        )

        self.active_cat = Category.objects.create(name='Electronics')
        self.inactive_cat = Category.objects.create(
            name='Archived', is_active=False
        )

        self.laptop = Product.objects.create(
            name='HP Pavilion 15',
            description='16GB RAM laptop',
            category=self.active_cat,
            brand='HP',
            price=Decimal('54999.50'),
            original_price=Decimal('60000.00'),
            stock_quantity=5,
        )
        self.mouse = Product.objects.create(
            name='Logitech Mouse',
            description='Wireless mouse',
            category=self.active_cat,
            brand='Logitech',
            price=Decimal('1250.25'),
            stock_quantity=10,
        )
        self.out_of_stock_product = Product.objects.create(
            name='Sold Out Keyboard',
            description='Out of stock',
            category=self.active_cat,
            brand='Keychron',
            price=Decimal('4999.00'),
            stock_quantity=0,
        )
        self.inactive_product = Product.objects.create(
            name='Legacy Phone',
            description='Inactive product',
            category=self.active_cat,
            brand='OldBrand',
            price=Decimal('9999.00'),
            stock_quantity=4,
            is_active=False,
        )
        self.inactive_cat_product = Product.objects.create(
            name='Archived Speaker',
            description='Category inactive',
            category=self.inactive_cat,
            brand='SoundCo',
            price=Decimal('3999.00'),
            stock_quantity=4,
            is_active=True,
        )

    def _item_url(self, item_id: int) -> str:
        return reverse('cart:cart-item-detail', args=[item_id])

    def test_anonymous_users_denied_access_to_all_cart_endpoints(self):
        self.assertEqual(self.client.get(self.cart_url).status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(
            self.client.post(
                self.add_item_url,
                {'product_id': self.laptop.id, 'quantity': 1},
                format='json',
            ).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            self.client.patch(
                self._item_url(1), {'quantity': 2}, format='json'
            ).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            self.client.delete(self._item_url(1)).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            self.client.delete(self.clear_cart_url).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

    def test_cart_auto_created_on_first_retrieval_and_persisted(self):
        self.assertEqual(Cart.objects.count(), 0)
        self.client.force_authenticate(user=self.user_a)

        res1 = self.client.get(self.cart_url)
        self.assertEqual(res1.status_code, status.HTTP_200_OK)
        self.assertEqual(res1.data['items'], [])
        self.assertEqual(res1.data['total_items'], 0)
        self.assertEqual(res1.data['subtotal'], '0.00')
        self.assertEqual(res1.data['total'], '0.00')
        self.assertIn('updated_at', res1.data)
        self.assertEqual(Cart.objects.filter(user=self.user_a).count(), 1)

        # Adding item persists across subsequent GET requests
        self.client.post(
            self.add_item_url,
            {'product_id': self.mouse.id, 'quantity': 2},
            format='json',
        )
        res2 = self.client.get(self.cart_url)
        self.assertEqual(res2.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res2.data['items']), 1)
        self.assertEqual(res2.data['total_items'], 2)
        self.assertEqual(res2.data['subtotal'], '2500.50')

    def test_unique_cart_product_constraint(self):
        cart = Cart.objects.create(user=self.user_a)
        CartItem.objects.create(cart=cart, product=self.laptop, quantity=1)
        with self.assertRaises(IntegrityError):
            CartItem.objects.create(cart=cart, product=self.laptop, quantity=2)

    def test_add_increment_update_remove_clear_and_decimal_totals(self):
        self.client.force_authenticate(user=self.user_a)

        # Add laptop (qty 1) ignoring any client-spoofed price/total fields
        add1 = self.client.post(
            self.add_item_url,
            {
                'product_id': self.laptop.id,
                'quantity': 1,
                'price': '1.00',
                'subtotal': '1.00',
            },
            format='json',
        )
        self.assertEqual(add1.status_code, status.HTTP_201_CREATED)
        self.assertEqual(add1.data['subtotal'], '54999.50')
        self.assertEqual(add1.data['total'], '54999.50')
        self.assertEqual(add1.data['total_items'], 1)
        laptop_item_id = add1.data['items'][0]['id']

        # Increment same product (+2 => qty 3)
        add2 = self.client.post(
            self.add_item_url,
            {'product_id': self.laptop.id, 'quantity': 2},
            format='json',
        )
        self.assertEqual(add2.status_code, status.HTTP_200_OK)
        self.assertEqual(len(add2.data['items']), 1)
        self.assertEqual(add2.data['items'][0]['quantity'], 3)
        self.assertEqual(add2.data['items'][0]['unit_price'], '54999.50')
        self.assertEqual(add2.data['items'][0]['line_total'], '164998.50')

        # Add mouse (qty 2)
        add_mouse = self.client.post(
            self.add_item_url,
            {'product_id': self.mouse.id, 'quantity': 2},
            format='json',
        )
        self.assertEqual(add_mouse.status_code, status.HTTP_201_CREATED)
        self.assertEqual(add_mouse.data['total_items'], 5)
        self.assertEqual(add_mouse.data['subtotal'], '167499.00')
        self.assertEqual(add_mouse.data['total'], '167499.00')

        # Update laptop exact quantity to 2
        patch_res = self.client.patch(
            self._item_url(laptop_item_id),
            {'quantity': 2},
            format='json',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data['total_items'], 4)
        # 2 * 54999.50 + 2 * 1250.25 = 109999.00 + 2500.50 = 112499.50
        self.assertEqual(patch_res.data['subtotal'], '112499.50')

        # Remove laptop item
        del_res = self.client.delete(self._item_url(laptop_item_id))
        self.assertEqual(del_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(del_res.data['items']), 1)
        self.assertEqual(del_res.data['total_items'], 2)
        self.assertEqual(del_res.data['subtotal'], '2500.50')

        # Clear cart
        clear_res = self.client.delete(self.clear_cart_url)
        self.assertEqual(clear_res.status_code, status.HTTP_200_OK)
        self.assertEqual(clear_res.data['items'], [])
        self.assertEqual(clear_res.data['total_items'], 0)
        self.assertEqual(clear_res.data['subtotal'], '0.00')
        self.assertEqual(clear_res.data['total'], '0.00')

    def test_stock_and_quantity_validation(self):
        self.client.force_authenticate(user=self.user_a)

        # Zero / negative quantity rejected
        self.assertEqual(
            self.client.post(
                self.add_item_url,
                {'product_id': self.laptop.id, 'quantity': 0},
                format='json',
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.post(
                self.add_item_url,
                {'product_id': self.laptop.id, 'quantity': -3},
                format='json',
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Out-of-stock product rejected
        oos_res = self.client.post(
            self.add_item_url,
            {'product_id': self.out_of_stock_product.id, 'quantity': 1},
            format='json',
        )
        self.assertEqual(oos_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Exceeding stock on initial add rejected (stock is 5)
        over_res = self.client.post(
            self.add_item_url,
            {'product_id': self.laptop.id, 'quantity': 6},
            format='json',
        )
        self.assertEqual(over_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Add 3 then try adding 3 more => total 6 > 5 rejected
        ok_res = self.client.post(
            self.add_item_url,
            {'product_id': self.laptop.id, 'quantity': 3},
            format='json',
        )
        self.assertEqual(ok_res.status_code, status.HTTP_201_CREATED)
        item_id = ok_res.data['items'][0]['id']

        inc_over = self.client.post(
            self.add_item_url,
            {'product_id': self.laptop.id, 'quantity': 3},
            format='json',
        )
        self.assertEqual(inc_over.status_code, status.HTTP_400_BAD_REQUEST)

        # Exceeding stock on PATCH rejected; invalid 0 on PATCH rejected
        patch_over = self.client.patch(
            self._item_url(item_id), {'quantity': 6}, format='json'
        )
        self.assertEqual(patch_over.status_code, status.HTTP_400_BAD_REQUEST)

        patch_zero = self.client.patch(
            self._item_url(item_id), {'quantity': 0}, format='json'
        )
        self.assertEqual(patch_zero.status_code, status.HTTP_400_BAD_REQUEST)

        # Exact stock boundary (5) succeeds
        patch_max = self.client.patch(
            self._item_url(item_id), {'quantity': 5}, format='json'
        )
        self.assertEqual(patch_max.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_max.data['total_items'], 5)

    def test_inactive_product_and_inactive_category_rejected(self):
        self.client.force_authenticate(user=self.user_a)

        res_inactive = self.client.post(
            self.add_item_url,
            {'product_id': self.inactive_product.id, 'quantity': 1},
            format='json',
        )
        self.assertEqual(res_inactive.status_code, status.HTTP_400_BAD_REQUEST)

        res_cat = self.client.post(
            self.add_item_url,
            {'product_id': self.inactive_cat_product.id, 'quantity': 1},
            format='json',
        )
        self.assertEqual(res_cat.status_code, status.HTTP_400_BAD_REQUEST)

        res_missing = self.client.post(
            self.add_item_url,
            {'product_id': 999999, 'quantity': 1},
            format='json',
        )
        self.assertEqual(res_missing.status_code, status.HTTP_400_BAD_REQUEST)

    def test_cross_user_isolation(self):
        self.client.force_authenticate(user=self.user_a)
        add_res = self.client.post(
            self.add_item_url,
            {'product_id': self.mouse.id, 'quantity': 2},
            format='json',
        )
        alice_item_id = add_res.data['items'][0]['id']

        # User B gets own empty cart and cannot read, update, or delete User A's item
        self.client.force_authenticate(user=self.user_b)
        bob_cart = self.client.get(self.cart_url)
        self.assertEqual(bob_cart.status_code, status.HTTP_200_OK)
        self.assertEqual(bob_cart.data['items'], [])

        self.assertEqual(
            self.client.patch(
                self._item_url(alice_item_id), {'quantity': 1}, format='json'
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.delete(self._item_url(alice_item_id)).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(CartItem.objects.filter(pk=alice_item_id, quantity=2).count(), 1)

    def test_unavailable_items_preserved_visible_and_excluded_from_payable_totals(self):
        self.client.force_authenticate(user=self.user_a)

        # User adds both laptop (qty 3, stock 5) and mouse (qty 2, stock 10)
        self.client.post(
            self.add_item_url,
            {'product_id': self.laptop.id, 'quantity': 3},
            format='json',
        )
        self.client.post(
            self.add_item_url,
            {'product_id': self.mouse.id, 'quantity': 2},
            format='json',
        )

        # Now laptop becomes inactive and mouse price changes
        self.laptop.is_active = False
        self.laptop.save(update_fields=['is_active'])
        self.mouse.price = Decimal('1500.00')
        self.mouse.save(update_fields=['price'])

        cart_res = self.client.get(self.cart_url)
        self.assertEqual(cart_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(cart_res.data['items']), 2)
        # total_items sums ALL item quantities (3 + 2 = 5)
        self.assertEqual(cart_res.data['total_items'], 5)
        # Payable subtotal/total includes ONLY available mouse (2 * 1500.00 = 3000.00)
        self.assertEqual(cart_res.data['subtotal'], '3000.00')
        self.assertEqual(cart_res.data['total'], '3000.00')

        laptop_entry = next(
            i for i in cart_res.data['items'] if i['product']['id'] == self.laptop.id
        )
        mouse_entry = next(
            i for i in cart_res.data['items'] if i['product']['id'] == self.mouse.id
        )
        self.assertFalse(laptop_entry['is_available'])
        self.assertEqual(
            laptop_entry['availability_message'],
            'This product is currently unavailable.',
        )
        self.assertTrue(mouse_entry['is_available'])
        self.assertIsNone(mouse_entry['availability_message'])

        # Cannot PATCH inactive item's quantity, but CAN delete it
        patch_inactive = self.client.patch(
            self._item_url(laptop_entry['id']), {'quantity': 1}, format='json'
        )
        self.assertEqual(patch_inactive.status_code, status.HTTP_400_BAD_REQUEST)

        # Reactivate laptop but lower stock below cart quantity (stock=2 < qty=3)
        self.laptop.is_active = True
        self.laptop.stock_quantity = 2
        self.laptop.save(update_fields=['is_active', 'stock_quantity'])

        stock_warn_res = self.client.get(self.cart_url)
        laptop_warn = next(
            i for i in stock_warn_res.data['items'] if i['product']['id'] == self.laptop.id
        )
        self.assertFalse(laptop_warn['is_available'])
        self.assertIn('Only 2 unit(s) available in stock.', laptop_warn['availability_message'])
        self.assertEqual(stock_warn_res.data['subtotal'], '3000.00')

        # Category becomes inactive => item flagged unavailable as well
        self.laptop.stock_quantity = 5
        self.laptop.save(update_fields=['stock_quantity'])
        self.active_cat.is_active = False
        self.active_cat.save(update_fields=['is_active'])

        cat_inactive_res = self.client.get(self.cart_url)
        self.assertFalse(cat_inactive_res.data['items'][0]['is_available'])
        self.assertFalse(cat_inactive_res.data['items'][1]['is_available'])
        self.assertEqual(cat_inactive_res.data['subtotal'], '0.00')
