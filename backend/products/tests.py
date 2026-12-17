import io
import shutil
import tempfile
from decimal import Decimal

from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from PIL import Image
from rest_framework import status
from rest_framework.test import APITestCase

from .models import Category, Product


class ProductAndCategoryTests(APITestCase):
    """Automated tests for Category and Product APIs, permissions, filters, and media."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls._temp_media_dir = tempfile.mkdtemp()
        cls._media_override = override_settings(MEDIA_ROOT=cls._temp_media_dir)
        cls._media_override.enable()

    @classmethod
    def tearDownClass(cls):
        cls._media_override.disable()
        shutil.rmtree(cls._temp_media_dir, ignore_errors=True)
        super().tearDownClass()

    def setUp(self):
        self.categories_url = reverse('products:category-list')
        self.products_url = reverse('products:product-list')

        self.admin_user = User.objects.create_user(
            username='adminuser',
            email='admin@example.com',
            password='AdminPassword!123',
            is_staff=True,
        )
        self.customer_user = User.objects.create_user(
            username='customeruser',
            email='customer@example.com',
            password='CustomerPassword!123',
        )

        self.laptops_category = Category.objects.create(
            name='Laptops',
            description='Portable computers and workstations',
        )
        self.accessories_category = Category.objects.create(
            name='Accessories',
            description='Peripherals and adapters',
        )

        self.hp_laptop = Product.objects.create(
            name='HP Pavilion 15',
            description='Everyday productivity laptop with 16GB RAM.',
            category=self.laptops_category,
            brand='HP',
            price=Decimal('55000.00'),
            original_price=Decimal('62000.00'),
            specifications={'ram': '16GB', 'storage': '512GB SSD'},
            warranty='1 Year Onsite Warranty',
            compatibility='Windows 11, USB-C peripherals',
            usage_instructions='Charge fully before first boot.',
            stock_quantity=12,
        )
        self.dell_laptop = Product.objects.create(
            name='Dell Inspiron 14',
            description='Compact business ultrabook.',
            category=self.laptops_category,
            brand='Dell',
            price=Decimal('68000.00'),
            original_price=Decimal('72000.00'),
            specifications={'ram': '16GB', 'storage': '1TB SSD'},
            warranty='2 Years ProSupport',
            compatibility='Windows 11, Ubuntu',
            usage_instructions='Use included 65W USB-C adapter.',
            stock_quantity=8,
        )
        self.hp_mouse = Product.objects.create(
            name='HP Wireless Mouse X200',
            description='Ergonomic 2.4GHz wireless mouse.',
            category=self.accessories_category,
            brand='HP',
            price=Decimal('1200.00'),
            original_price=Decimal('1500.00'),
            specifications={'dpi': '1600', 'connectivity': '2.4GHz USB'},
            warranty='1 Year Replacement',
            compatibility='Windows, macOS, Linux',
            usage_instructions='Plug the USB receiver into an available port.',
            stock_quantity=50,
        )
        self.inactive_product = Product.objects.create(
            name='Discontinued Legacy Tablet',
            description='No longer sold.',
            category=self.laptops_category,
            brand='LegacyBrand',
            price=Decimal('15000.00'),
            stock_quantity=0,
            is_active=False,
        )

    def _authenticate(self, user):
        self.client.force_authenticate(user=user)

    def _make_test_image(self, filename='product.png', image_format='PNG'):
        buffer = io.BytesIO()
        img = Image.new('RGB', (100, 100), color=(30, 120, 200))
        img.save(buffer, format=image_format)
        buffer.seek(0)
        return SimpleUploadedFile(
            filename,
            buffer.getvalue(),
            content_type=f'image/{image_format.lower()}',
        )

    def test_category_creation_generates_slug(self):
        self._authenticate(self.admin_user)
        response = self.client.post(
            self.categories_url,
            {
                'name': 'Smart Home Devices',
                'description': 'Voice assistants and smart plugs',
            },
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['slug'], 'smart-home-devices')
        self.assertTrue(response.data['is_active'])

    def test_duplicate_category_prevention(self):
        self._authenticate(self.admin_user)
        response = self.client.post(
            self.categories_url,
            {'name': 'laptops', 'description': 'Duplicate name'},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('name', response.data)

    def test_product_creation_and_category_relationship(self):
        self._authenticate(self.admin_user)
        payload = {
            'name': 'Logitech MX Master 3S',
            'description': 'Quiet wireless performance mouse.',
            'category': self.accessories_category.id,
            'brand': 'Logitech',
            'price': '8995.00',
            'original_price': '10995.00',
            'specifications': {'dpi': '8000', 'bluetooth': True},
            'warranty': '1 Year Limited Hardware Warranty',
            'compatibility': 'Windows, macOS, Linux, iPadOS',
            'usage_instructions': 'Pair via Logi Bolt or Bluetooth.',
            'stock_quantity': 25,
        }
        response = self.client.post(self.products_url, payload, format='json')

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['slug'], 'logitech-mx-master-3s')
        self.assertEqual(response.data['category']['id'], self.accessories_category.id)
        self.assertEqual(response.data['category']['name'], 'Accessories')
        self.assertEqual(self.accessories_category.products.count(), 2)

    def test_product_validation_rejects_invalid_prices(self):
        self._authenticate(self.admin_user)

        zero_price_payload = {
            'name': 'Invalid Free Laptop',
            'description': 'Invalid zero price',
            'category': self.laptops_category.id,
            'brand': 'HP',
            'price': '0.00',
            'stock_quantity': 5,
        }
        zero_res = self.client.post(self.products_url, zero_price_payload, format='json')
        self.assertEqual(zero_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('price', zero_res.data)

        lower_original_payload = {
            'name': 'Invalid Discount Laptop',
            'description': 'Original price lower than selling price',
            'category': self.laptops_category.id,
            'brand': 'HP',
            'price': '50000.00',
            'original_price': '45000.00',
            'stock_quantity': 5,
        }
        orig_res = self.client.post(
            self.products_url, lower_original_payload, format='json'
        )
        self.assertEqual(orig_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('original_price', orig_res.data)

    def test_anonymous_user_views_active_products_and_categories(self):
        cat_res = self.client.get(self.categories_url)
        self.assertEqual(cat_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(cat_res.data), 2)

        prod_res = self.client.get(self.products_url)
        self.assertEqual(prod_res.status_code, status.HTTP_200_OK)
        # Only 3 active products should be returned (inactive_product excluded)
        self.assertEqual(len(prod_res.data), 3)
        returned_names = {item['name'] for item in prod_res.data}
        self.assertNotIn(self.inactive_product.name, returned_names)

    def test_product_detail_retrieval(self):
        detail_url = reverse('products:product-detail', args=[self.hp_laptop.id])
        response = self.client.get(detail_url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['name'], 'HP Pavilion 15')
        self.assertEqual(response.data['warranty'], '1 Year Onsite Warranty')
        self.assertEqual(response.data['specifications'], {'ram': '16GB', 'storage': '512GB SSD'})
        self.assertEqual(response.data['category']['name'], 'Laptops')

    def test_product_search_category_price_and_brand_filtering(self):
        search_res = self.client.get(self.products_url, {'search': 'HP'})
        self.assertEqual(search_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(search_res.data), 2)

        cat_res = self.client.get(
            self.products_url, {'category': self.laptops_category.id}
        )
        self.assertEqual(cat_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(cat_res.data), 2)

        price_res = self.client.get(
            self.products_url, {'min_price': '30000', 'max_price': '70000'}
        )
        self.assertEqual(price_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(price_res.data), 2)

        brand_res = self.client.get(self.products_url, {'brand': 'dell'})
        self.assertEqual(brand_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(brand_res.data), 1)
        self.assertEqual(brand_res.data[0]['name'], 'Dell Inspiron 14')

    def test_product_sorting_by_price_and_newest(self):
        asc_res = self.client.get(self.products_url, {'ordering': 'price'})
        self.assertEqual(asc_res.status_code, status.HTTP_200_OK)
        prices = [Decimal(item['price']) for item in asc_res.data]
        self.assertEqual(prices, sorted(prices))

        desc_res = self.client.get(self.products_url, {'ordering': '-price'})
        self.assertEqual(desc_res.status_code, status.HTTP_200_OK)
        desc_prices = [Decimal(item['price']) for item in desc_res.data]
        self.assertEqual(desc_prices, sorted(desc_prices, reverse=True))

        newest_res = self.client.get(self.products_url, {'ordering': '-created_at'})
        self.assertEqual(newest_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(newest_res.data), 3)

    def test_customer_and_anonymous_cannot_modify_products_or_categories(self):
        payload = {
            'name': 'Unauthorized Product',
            'description': 'Should fail',
            'category': self.laptops_category.id,
            'brand': 'Test',
            'price': '1000.00',
            'stock_quantity': 1,
        }

        anon_res = self.client.post(self.products_url, payload, format='json')
        self.assertEqual(anon_res.status_code, status.HTTP_401_UNAUTHORIZED)

        self._authenticate(self.customer_user)
        cust_post = self.client.post(self.products_url, payload, format='json')
        self.assertEqual(cust_post.status_code, status.HTTP_403_FORBIDDEN)

        detail_url = reverse('products:product-detail', args=[self.hp_laptop.id])
        cust_patch = self.client.patch(detail_url, {'price': '10.00'}, format='json')
        self.assertEqual(cust_patch.status_code, status.HTTP_403_FORBIDDEN)

        cust_del = self.client.delete(detail_url)
        self.assertEqual(cust_del.status_code, status.HTTP_403_FORBIDDEN)

        cat_post = self.client.post(
            self.categories_url, {'name': 'Blocked Category'}, format='json'
        )
        self.assertEqual(cat_post.status_code, status.HTTP_403_FORBIDDEN)

    def test_admin_can_update_and_delete_products(self):
        self._authenticate(self.admin_user)
        detail_url = reverse('products:product-detail', args=[self.hp_laptop.id])

        patch_res = self.client.patch(
            detail_url,
            {'price': '52999.00', 'stock_quantity': 20},
            format='json',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data['price'], '52999.00')
        self.assertEqual(patch_res.data['stock_quantity'], 20)

        delete_res = self.client.delete(detail_url)
        self.assertEqual(delete_res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Product.objects.filter(id=self.hp_laptop.id).exists())

    def test_product_image_upload_handling_and_validation(self):
        self._authenticate(self.admin_user)

        valid_payload = {
            'name': 'HP Envy x360',
            'description': 'Convertible touchscreen laptop.',
            'category': self.laptops_category.id,
            'brand': 'HP',
            'price': '85000.00',
            'stock_quantity': 5,
            'image': self._make_test_image('envy.png', 'PNG'),
        }
        upload_res = self.client.post(
            self.products_url, valid_payload, format='multipart'
        )
        self.assertEqual(upload_res.status_code, status.HTTP_201_CREATED)
        self.assertIsNotNone(upload_res.data['image'])
        self.assertIn('/media/products/', upload_res.data['image'])

        invalid_file = SimpleUploadedFile(
            'malware.txt', b'not-an-image', content_type='text/plain'
        )
        invalid_payload = {
            'name': 'Invalid Image Product',
            'description': 'Should reject non-image upload.',
            'category': self.laptops_category.id,
            'brand': 'HP',
            'price': '10000.00',
            'stock_quantity': 1,
            'image': invalid_file,
        }
        invalid_res = self.client.post(
            self.products_url, invalid_payload, format='multipart'
        )
        self.assertEqual(invalid_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('image', invalid_res.data)

    def test_category_update_image_search_filter_and_safe_deletion(self):
        empty_cat = Category.objects.create(
            name='Wearables',
            description='Smart watches and bands',
            is_active=False,
        )

        # Customer sees only active categories even if passing ?is_active=false
        self._authenticate(self.customer_user)
        cust_res = self.client.get(self.categories_url, {'is_active': 'false'})
        self.assertEqual(cust_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(cust_res.data), 2)

        # Customer cannot delete an empty category
        empty_url = reverse('products:category-detail', args=[empty_cat.id])
        self.assertEqual(
            self.client.delete(empty_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Admin searches and filters categories
        self._authenticate(self.admin_user)
        all_cats = self.client.get(self.categories_url)
        self.assertEqual(len(all_cats.data), 3)

        inactive_cats = self.client.get(self.categories_url, {'is_active': 'false'})
        self.assertEqual(len(inactive_cats.data), 1)
        self.assertEqual(inactive_cats.data[0]['id'], empty_cat.id)
        self.assertEqual(inactive_cats.data[0]['product_count'], 0)

        search_cats = self.client.get(self.categories_url, {'search': 'laptop'})
        self.assertEqual(len(search_cats.data), 1)
        self.assertEqual(search_cats.data[0]['product_count'], 3)

        # Admin updates category image and activates it
        patch_res = self.client.patch(
            empty_url,
            {
                'is_active': True,
                'image': self._make_test_image('wearables.png', 'PNG'),
            },
            format='multipart',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertTrue(patch_res.data['is_active'])
        self.assertIn('/media/categories/', patch_res.data['image'])

        # Reject invalid image format on category
        bad_img = SimpleUploadedFile('doc.txt', b'not-img', content_type='text/plain')
        bad_patch = self.client.patch(
            empty_url, {'image': bad_img}, format='multipart'
        )
        self.assertEqual(bad_patch.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('image', bad_patch.data)

        # Safe deletion: category with dependent products CANNOT be deleted
        laptops_url = reverse('products:category-detail', args=[self.laptops_category.id])
        blocked_del = self.client.delete(laptops_url)
        self.assertEqual(blocked_del.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(blocked_del.data['product_count'], 3)
        self.assertTrue(Category.objects.filter(pk=self.laptops_category.id).exists())
        self.assertTrue(Product.objects.filter(category=self.laptops_category).exists())

        # Empty category CAN be deleted cleanly
        ok_del = self.client.delete(empty_url)
        self.assertEqual(ok_del.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Category.objects.filter(pk=empty_cat.id).exists())

    def test_admin_product_filters_sorting_and_activation(self):
        low_stock_active = Product.objects.create(
            name='USB-C Hub',
            description='Low stock active item.',
            category=self.accessories_category,
            brand='Anker',
            price=Decimal('2499.00'),
            stock_quantity=3,
            is_active=True,
        )

        # Customer cannot bypass active restriction using ?is_active=false
        self._authenticate(self.customer_user)
        cust_res = self.client.get(self.products_url, {'is_active': 'false'})
        self.assertEqual(cust_res.status_code, status.HTTP_200_OK)
        self.assertNotIn(
            self.inactive_product.id, {item['id'] for item in cust_res.data}
        )

        # Admin filters inactive, low-stock, and sorts by stock_quantity / name
        self._authenticate(self.admin_user)
        inactive_res = self.client.get(self.products_url, {'is_active': 'false'})
        self.assertEqual(len(inactive_res.data), 1)
        self.assertEqual(inactive_res.data[0]['id'], self.inactive_product.id)

        low_stock_res = self.client.get(
            self.products_url, {'is_active': 'true', 'low_stock': 'true'}
        )
        self.assertEqual(
            [item['id'] for item in low_stock_res.data], [low_stock_active.id]
        )

        stock_sorted = self.client.get(self.products_url, {'ordering': 'stock_quantity'})
        stocks = [item['stock_quantity'] for item in stock_sorted.data]
        self.assertEqual(stocks, sorted(stocks))

        # Toggle activation via PATCH
        hub_url = reverse('products:product-detail', args=[low_stock_active.id])
        toggle_res = self.client.patch(hub_url, {'is_active': False}, format='json')
        self.assertEqual(toggle_res.status_code, status.HTTP_200_OK)
        self.assertFalse(toggle_res.data['is_active'])
