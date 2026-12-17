import api from './api';
import { CATEGORIES_UPDATED_EVENT, ENDPOINTS } from './endpoints';

function notifyCategoriesUpdated() {
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CATEGORIES_UPDATED_EVENT));
  }
}

function buildCategoryRequestPayload(payload = {}) {
  const hasNewImage = typeof File !== 'undefined' && payload.image instanceof File;

  if (hasNewImage) {
    const formData = new FormData();
    if (payload.name !== undefined) formData.append('name', String(payload.name).trim());
    if (payload.description !== undefined) {
      formData.append('description', String(payload.description ?? ''));
    }
    if (payload.is_active !== undefined) {
      formData.append('is_active', payload.is_active ? 'true' : 'false');
    }
    formData.append('image', payload.image);
    return formData;
  }

  const body = {};
  if (payload.name !== undefined) body.name = String(payload.name).trim();
  if (payload.description !== undefined) body.description = String(payload.description ?? '');
  if (payload.is_active !== undefined) body.is_active = Boolean(payload.is_active);
  if (payload.removeImage) body.image = null;
  return body;
}

export async function getCategories(params = {}) {
  const response = await api.get(ENDPOINTS.CATALOG.CATEGORIES, { params });
  const data = response.data;
  if (Array.isArray(data)) {
    return data;
  }
  if (data && Array.isArray(data.results)) {
    return data.results;
  }
  return [];
}

export async function createCategory(payload) {
  const body = buildCategoryRequestPayload(payload);
  const response = await api.post(ENDPOINTS.CATALOG.CATEGORIES, body);
  notifyCategoriesUpdated();
  return response.data;
}

export async function updateCategory(categoryId, payload) {
  const body = buildCategoryRequestPayload(payload);
  const response = await api.patch(ENDPOINTS.CATALOG.CATEGORY_DETAIL(categoryId), body);
  notifyCategoriesUpdated();
  return response.data;
}

export async function deleteCategory(categoryId) {
  await api.delete(ENDPOINTS.CATALOG.CATEGORY_DETAIL(categoryId));
  notifyCategoriesUpdated();
}
