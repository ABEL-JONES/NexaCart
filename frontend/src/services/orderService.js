import api from './api';
import { ENDPOINTS } from './endpoints';

export async function placeOrder(payload) {
  const response = await api.post(ENDPOINTS.ORDERS.LIST_CREATE, payload);
  return response.data;
}

export async function getOrders() {
  const response = await api.get(ENDPOINTS.ORDERS.LIST_CREATE);
  const data = response.data;
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.results)) return data.results;
  return [];
}

export async function getOrderById(orderId) {
  const response = await api.get(ENDPOINTS.ORDERS.DETAIL(orderId));
  return response.data;
}

export async function cancelOrder(orderId) {
  const response = await api.post(ENDPOINTS.ORDERS.CANCEL(orderId));
  return response.data;
}

export async function getAdminOrders({ search = '', status = '' } = {}) {
  const params = {};
  const trimmedSearch = String(search || '').trim();
  const trimmedStatus = String(status || '').trim();
  if (trimmedSearch) params.search = trimmedSearch;
  if (trimmedStatus) params.status = trimmedStatus;

  const response = await api.get(ENDPOINTS.ORDERS.ADMIN_LIST, { params });
  const data = response.data;
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.results)) return data.results;
  return [];
}

export async function getAdminDashboard() {
  const response = await api.get(ENDPOINTS.ORDERS.ADMIN_DASHBOARD);
  return response.data;
}

export async function getAdminOrderSummary() {
  const response = await api.get(ENDPOINTS.ORDERS.ADMIN_SUMMARY);
  return response.data;
}

export async function getAdminOrderById(orderId) {
  const response = await api.get(ENDPOINTS.ORDERS.ADMIN_DETAIL(orderId));
  return response.data;
}

export async function updateAdminOrderStatus(orderId, status) {
  const response = await api.patch(ENDPOINTS.ORDERS.ADMIN_STATUS(orderId), {
    status,
  });
  return response.data;
}
