import { API_BASE_URL } from '../services/api';

const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function formatPrice(value) {
  if (value === null || value === undefined || value === '') {
    return 'Price unavailable';
  }
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return 'Price unavailable';
  }
  return INR_FORMATTER.format(numeric);
}

export function getDiscountPercentage(price, originalPrice) {
  const current = Number(price);
  const original = Number(originalPrice);
  if (
    !Number.isFinite(current) ||
    !Number.isFinite(original) ||
    current <= 0 ||
    original <= current
  ) {
    return null;
  }
  const pct = Math.round(((original - current) / original) * 100);
  return pct > 0 ? pct : null;
}

export function resolveMediaUrl(imagePath) {
  if (!imagePath || typeof imagePath !== 'string') {
    return null;
  }
  const trimmed = imagePath.trim();
  if (!trimmed) {
    return null;
  }
  if (/^(https?:\/\/|blob:|data:)/i.test(trimmed)) {
    return trimmed;
  }
  // Derive backend origin from API_BASE_URL (e.g., http://127.0.0.1:8000/api -> http://127.0.0.1:8000)
  const origin = API_BASE_URL.replace(/\/api\/?$/i, '');
  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${origin}${normalizedPath}`;
}

export function formatDateTime(value) {
  if (!value) return 'N/A';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return String(value);
  }
  return parsed.toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}
