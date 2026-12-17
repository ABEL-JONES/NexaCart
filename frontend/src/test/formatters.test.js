import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../services/api';
import {
  createCategory,
  deleteCategory,
  updateCategory,
} from '../services/categoryService';
import { CATEGORIES_UPDATED_EVENT } from '../services/endpoints';
import { resolveMediaUrl } from '../utils/formatters';

vi.mock('../services/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
  API_BASE_URL: 'http://127.0.0.1:8000/api',
}));

describe('resolveMediaUrl', () => {
  it('preserves http, https, blob, and data URLs without rewriting them', () => {
    expect(resolveMediaUrl('http://cdn.example.com/item.png')).toBe(
      'http://cdn.example.com/item.png'
    );
    expect(resolveMediaUrl('https://cdn.example.com/item.png')).toBe(
      'https://cdn.example.com/item.png'
    );
    expect(resolveMediaUrl('blob:http://localhost:5173/1234-5678-90ab')).toBe(
      'blob:http://localhost:5173/1234-5678-90ab'
    );
    expect(resolveMediaUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(
      'data:image/png;base64,iVBORw0KGgo='
    );
  });

  it('resolves relative media paths against API origin and handles empty values', () => {
    expect(resolveMediaUrl('/media/products/laptop.png')).toBe(
      'http://127.0.0.1:8000/media/products/laptop.png'
    );
    expect(resolveMediaUrl('media/categories/audio.webp')).toBe(
      'http://127.0.0.1:8000/media/categories/audio.webp'
    );
    expect(resolveMediaUrl('')).toBeNull();
    expect(resolveMediaUrl('   ')).toBeNull();
    expect(resolveMediaUrl(null)).toBeNull();
    expect(resolveMediaUrl(undefined)).toBeNull();
  });
});

describe('categoryService refresh notification', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('dispatches CATEGORIES_UPDATED_EVENT after create, update, and delete', async () => {
    const listener = vi.fn();
    window.addEventListener(CATEGORIES_UPDATED_EVENT, listener);

    api.post.mockResolvedValueOnce({ data: { id: 10, name: 'Audio' } });
    await createCategory({ name: 'Audio', is_active: true });

    api.patch.mockResolvedValueOnce({ data: { id: 10, name: 'Audio Gear' } });
    await updateCategory(10, { name: 'Audio Gear' });

    api.delete.mockResolvedValueOnce({});
    await deleteCategory(10);

    expect(listener).toHaveBeenCalledTimes(3);
    window.removeEventListener(CATEGORIES_UPDATED_EVENT, listener);
  });
});
