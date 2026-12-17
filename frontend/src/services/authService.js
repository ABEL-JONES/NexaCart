import api from './api';
import { ENDPOINTS } from './endpoints';

export async function registerUser(payload) {
  const response = await api.post(ENDPOINTS.AUTH.REGISTER, payload);
  return response.data;
}

export async function loginUser(credentials) {
  const response = await api.post(ENDPOINTS.AUTH.LOGIN, credentials);
  return response.data;
}

export async function fetchUserProfile() {
  const response = await api.get(ENDPOINTS.AUTH.PROFILE);
  return response.data;
}
