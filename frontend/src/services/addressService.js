import api from './api';
import { ENDPOINTS } from './endpoints';

export async function getAddresses() {
  const response = await api.get(ENDPOINTS.ADDRESSES.LIST);
  const data = response.data;
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.results)) return data.results;
  return [];
}

export async function createAddress(payload) {
  const response = await api.post(ENDPOINTS.ADDRESSES.LIST, payload);
  return response.data;
}

export async function updateAddress(addressId, payload) {
  const response = await api.patch(ENDPOINTS.ADDRESSES.DETAIL(addressId), payload);
  return response.data;
}

export async function deleteAddress(addressId) {
  await api.delete(ENDPOINTS.ADDRESSES.DETAIL(addressId));
}
