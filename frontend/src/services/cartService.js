import api from './api';
import { ENDPOINTS } from './endpoints';

export async function getCart() {
  const response = await api.get(ENDPOINTS.CART.DETAIL);
  return response.data;
}

export async function addCartItem(productId, quantity = 1) {
  const response = await api.post(ENDPOINTS.CART.ITEMS, {
    product_id: productId,
    quantity,
  });
  return response.data;
}

export async function updateCartItem(itemId, quantity) {
  const response = await api.patch(ENDPOINTS.CART.ITEM_DETAIL(itemId), {
    quantity,
  });
  return response.data;
}

export async function removeCartItem(itemId) {
  const response = await api.delete(ENDPOINTS.CART.ITEM_DETAIL(itemId));
  return response.data;
}

export async function clearUserCart() {
  const response = await api.delete(ENDPOINTS.CART.CLEAR);
  return response.data;
}
