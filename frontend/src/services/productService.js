import api from './api';
import { ENDPOINTS } from './endpoints';

export function buildProductQueryParams({
  search = '',
  category = '',
  brand = '',
  minPrice = '',
  maxPrice = '',
  ordering = '-created_at',
  isActive = '',
  lowStock = '',
} = {}) {
  const params = {};

  const trimmedSearch = String(search || '').trim();
  if (trimmedSearch) {
    params.search = trimmedSearch;
  }

  const trimmedCategory = String(category || '').trim();
  if (trimmedCategory) {
    params.category = trimmedCategory;
  }

  const trimmedBrand = String(brand || '').trim();
  if (trimmedBrand) {
    params.brand = trimmedBrand;
  }

  const trimmedMin = String(minPrice ?? '').trim();
  if (trimmedMin !== '') {
    params.min_price = trimmedMin;
  }

  const trimmedMax = String(maxPrice ?? '').trim();
  if (trimmedMax !== '') {
    params.max_price = trimmedMax;
  }

  if (isActive !== '' && isActive !== undefined && isActive !== null) {
    params.is_active = String(isActive);
  }

  if (lowStock !== '' && lowStock !== undefined && lowStock !== null) {
    params.low_stock = String(lowStock);
  }

  if (ordering) {
    params.ordering = ordering;
  }

  return params;
}

function buildProductRequestPayload(payload = {}) {
  const hasNewImage = typeof File !== 'undefined' && payload.image instanceof File;
  const specObject =
    payload.specifications && typeof payload.specifications === 'object'
      ? payload.specifications
      : {};

  if (hasNewImage) {
    const formData = new FormData();
    if (payload.name !== undefined) formData.append('name', String(payload.name).trim());
    if (payload.description !== undefined) {
      formData.append('description', String(payload.description ?? ''));
    }
    if (payload.category !== undefined) {
      formData.append('category', String(payload.category));
    }
    if (payload.brand !== undefined) formData.append('brand', String(payload.brand).trim());
    if (payload.price !== undefined) formData.append('price', String(payload.price));

    if (payload.original_price !== undefined) {
      const orig = String(payload.original_price ?? '').trim();
      formData.append('original_price', orig);
    }

    if (payload.specifications !== undefined) {
      formData.append('specifications', JSON.stringify(specObject));
    }
    if (payload.warranty !== undefined) {
      formData.append('warranty', String(payload.warranty ?? ''));
    }
    if (payload.compatibility !== undefined) {
      formData.append('compatibility', String(payload.compatibility ?? ''));
    }
    if (payload.usage_instructions !== undefined) {
      formData.append('usage_instructions', String(payload.usage_instructions ?? ''));
    }
    if (payload.stock_quantity !== undefined) {
      formData.append('stock_quantity', String(payload.stock_quantity));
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
  if (payload.category !== undefined) body.category = Number(payload.category);
  if (payload.brand !== undefined) body.brand = String(payload.brand).trim();
  if (payload.price !== undefined) body.price = String(payload.price).trim();
  if (payload.original_price !== undefined) {
    const orig = String(payload.original_price ?? '').trim();
    body.original_price = orig === '' ? null : orig;
  }
  if (payload.specifications !== undefined) body.specifications = specObject;
  if (payload.warranty !== undefined) body.warranty = String(payload.warranty ?? '');
  if (payload.compatibility !== undefined) {
    body.compatibility = String(payload.compatibility ?? '');
  }
  if (payload.usage_instructions !== undefined) {
    body.usage_instructions = String(payload.usage_instructions ?? '');
  }
  if (payload.stock_quantity !== undefined) {
    body.stock_quantity = Number(payload.stock_quantity);
  }
  if (payload.is_active !== undefined) body.is_active = Boolean(payload.is_active);
  if (payload.removeImage) body.image = null;
  return body;
}

export async function getProducts(filters = {}) {
  const params = buildProductQueryParams(filters);
  const response = await api.get(ENDPOINTS.CATALOG.PRODUCTS, { params });
  const data = response.data;
  if (Array.isArray(data)) {
    return data;
  }
  if (data && Array.isArray(data.results)) {
    return data.results;
  }
  return [];
}

export async function getProductById(productId) {
  const response = await api.get(ENDPOINTS.CATALOG.PRODUCT_DETAIL(productId));
  return response.data;
}

export async function createProduct(payload) {
  const body = buildProductRequestPayload(payload);
  const response = await api.post(ENDPOINTS.CATALOG.PRODUCTS, body);
  return response.data;
}

export async function updateProduct(productId, payload) {
  const body = buildProductRequestPayload(payload);
  const response = await api.patch(ENDPOINTS.CATALOG.PRODUCT_DETAIL(productId), body);
  return response.data;
}

export async function deleteProduct(productId) {
  await api.delete(ENDPOINTS.CATALOG.PRODUCT_DETAIL(productId));
}
