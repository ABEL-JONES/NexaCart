from django.contrib.auth.models import User
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase


class AccountsAuthenticationTests(APITestCase):
    """Integration tests for JWT authentication, profile, and admin access."""

    def setUp(self):
        self.register_url = reverse('accounts:register')
        self.login_url = reverse('accounts:login')
        self.refresh_url = reverse('accounts:token_refresh')
        self.verify_url = reverse('accounts:token_verify')
        self.profile_url = reverse('accounts:profile')
        self.admin_users_url = reverse('accounts:admin_user_list')

        self.valid_registration_payload = {
            'username': 'johndoe',
            'email': 'John.Doe@example.com',
            'first_name': 'John',
            'last_name': 'Doe',
            'password': 'StrongPassword!987',
            'confirm_password': 'StrongPassword!987',
        }

    def _create_customer(self, username='customer1', email='customer1@example.com'):
        return User.objects.create_user(
            username=username,
            email=email,
            first_name='Customer',
            last_name='One',
            password='StrongPassword!987',
        )

    def _login_and_get_tokens(self, username, password='StrongPassword!987'):
        response = self.client.post(
            self.login_url,
            {'username': username, 'password': password},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        return response.data

    def test_successful_registration_hashes_password_and_prevents_escalation(self):
        payload = {
            **self.valid_registration_payload,
            'is_staff': True,
            'is_superuser': True,
        }
        response = self.client.post(self.register_url, payload, format='json')

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIn('user', response.data)
        self.assertNotIn('password', response.data['user'])
        self.assertEqual(response.data['user']['email'], 'john.doe@example.com')
        self.assertFalse(response.data['user']['is_staff'])
        self.assertFalse(response.data['user']['is_superuser'])

        user = User.objects.get(username='johndoe')
        self.assertNotEqual(user.password, 'StrongPassword!987')
        self.assertTrue(user.check_password('StrongPassword!987'))
        self.assertFalse(user.is_staff)
        self.assertFalse(user.is_superuser)

    def test_duplicate_username_rejected(self):
        self._create_customer(username='johndoe', email='other@example.com')

        response = self.client.post(
            self.register_url,
            {**self.valid_registration_payload, 'username': 'JohnDoe'},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('username', response.data)

    def test_duplicate_email_rejected(self):
        self._create_customer(username='existinguser', email='john.doe@example.com')

        response = self.client.post(
            self.register_url,
            self.valid_registration_payload,
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('email', response.data)

    def test_password_validation_weak_and_mismatch(self):
        weak_payload = {
            **self.valid_registration_payload,
            'password': '123',
            'confirm_password': '123',
        }
        weak_response = self.client.post(self.register_url, weak_payload, format='json')
        self.assertEqual(weak_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('password', weak_response.data)

        mismatch_payload = {
            **self.valid_registration_payload,
            'confirm_password': 'DifferentPassword!987',
        }
        mismatch_response = self.client.post(
            self.register_url, mismatch_payload, format='json'
        )
        self.assertEqual(mismatch_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('confirm_password', mismatch_response.data)

    def test_successful_login_returns_tokens_and_user_info(self):
        self._create_customer(username='customer1', email='customer1@example.com')

        response = self.client.post(
            self.login_url,
            {'username': 'customer1', 'password': 'StrongPassword!987'},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn('access', response.data)
        self.assertIn('refresh', response.data)
        self.assertIn('user', response.data)
        self.assertEqual(response.data['user']['username'], 'customer1')
        self.assertNotIn('password', response.data['user'])

    def test_invalid_login_returns_unauthorized(self):
        self._create_customer(username='customer1', email='customer1@example.com')

        response = self.client.post(
            self.login_url,
            {'username': 'customer1', 'password': 'WrongPassword!123'},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_jwt_token_refresh_and_verify(self):
        self._create_customer(username='customer1', email='customer1@example.com')
        tokens = self._login_and_get_tokens('customer1')

        verify_response = self.client.post(
            self.verify_url,
            {'token': tokens['access']},
            format='json',
        )
        self.assertEqual(verify_response.status_code, status.HTTP_200_OK)

        refresh_response = self.client.post(
            self.refresh_url,
            {'refresh': tokens['refresh']},
            format='json',
        )
        self.assertEqual(refresh_response.status_code, status.HTTP_200_OK)
        self.assertIn('access', refresh_response.data)

    def test_access_and_update_profile_with_valid_token(self):
        user = self._create_customer(username='customer1', email='customer1@example.com')
        tokens = self._login_and_get_tokens('customer1')

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")

        get_response = self.client.get(self.profile_url)
        self.assertEqual(get_response.status_code, status.HTTP_200_OK)
        self.assertEqual(get_response.data['username'], 'customer1')
        self.assertNotIn('password', get_response.data)

        put_response = self.client.put(
            self.profile_url,
            {
                'first_name': 'Updated',
                'last_name': 'Name',
                'email': 'updated.customer@example.com',
                'is_staff': True,
                'is_superuser': True,
                'username': 'hacked',
            },
            format='json',
        )
        self.assertEqual(put_response.status_code, status.HTTP_200_OK)
        self.assertEqual(put_response.data['first_name'], 'Updated')
        self.assertEqual(put_response.data['last_name'], 'Name')
        self.assertEqual(put_response.data['email'], 'updated.customer@example.com')
        self.assertEqual(put_response.data['username'], 'customer1')
        self.assertFalse(put_response.data['is_staff'])
        self.assertFalse(put_response.data['is_superuser'])

        user.refresh_from_db()
        self.assertFalse(user.is_staff)
        self.assertFalse(user.is_superuser)
        self.assertEqual(user.username, 'customer1')

    def test_access_profile_without_token_rejected(self):
        get_response = self.client.get(self.profile_url)
        put_response = self.client.put(
            self.profile_url,
            {'first_name': 'NoAuth'},
            format='json',
        )

        self.assertEqual(get_response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(put_response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_customer_cannot_access_admin_endpoint_but_staff_can(self):
        self._create_customer(username='customer1', email='customer1@example.com')
        customer_tokens = self._login_and_get_tokens('customer1')

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {customer_tokens['access']}")
        customer_response = self.client.get(self.admin_users_url)
        self.assertEqual(customer_response.status_code, status.HTTP_403_FORBIDDEN)

        User.objects.create_user(
            username='adminstaff',
            email='admin@example.com',
            password='StrongPassword!987',
            is_staff=True,
        )
        staff_tokens = self._login_and_get_tokens('adminstaff')
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {staff_tokens['access']}")
        staff_response = self.client.get(self.admin_users_url)
        self.assertEqual(staff_response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(staff_response.data), 2)
