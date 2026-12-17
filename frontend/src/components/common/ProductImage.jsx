import { useEffect, useState } from 'react';
import { resolveMediaUrl } from '../../utils/formatters';

export const PRODUCT_IMAGE_PRESETS = {
  card: 'nxc-media-card',
  category: 'nxc-media-category',
  detail: 'nxc-media-detail',
  'thumb-sm': 'nxc-media-thumb-sm',
  'thumb-md': 'nxc-media-thumb-md',
};

/**
 * Responsive product/category image container with URL resolution, aspect-safe
 * containment, reusable size presets, and accessible fallback UI.
 */
function ProductImage({
  src,
  alt,
  className = '',
  fallbackLabel = 'No image available',
  size,
  heightClass = 'nexacart-media-box',
}) {
  const resolvedSrc = resolveMediaUrl(src);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [resolvedSrc]);

  const resolvedSizeClass =
    (size && PRODUCT_IMAGE_PRESETS[size]) || heightClass || 'nexacart-media-box';
  const isCompactThumb = size === 'thumb-sm' || size === 'thumb-md';
  const iconSize = size === 'thumb-sm' ? 18 : size === 'thumb-md' ? 24 : 36;
  const paddingClass = isCompactThumb ? 'p-1' : 'p-3';

  if (!resolvedSrc || hasError) {
    return (
      <div
        className={`${resolvedSizeClass} nexacart-media-fallback d-flex flex-column justify-content-center align-items-center text-muted ${paddingClass} text-center ${className}`.trim()}
        role="img"
        aria-label={alt || fallbackLabel}
      >
        <svg
          width={iconSize}
          height={iconSize}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={size === 'thumb-sm' ? 'opacity-50' : 'mb-2 opacity-50'}
        >
          <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
          <circle cx="8.5" cy="8.5" r="1.5" />
          <polyline points="21 15 16 10 5 21" />
        </svg>
        <span className="small nxc-media-fallback-label">{fallbackLabel}</span>
      </div>
    );
  }

  return (
    <div className={`${resolvedSizeClass} nexacart-media-frame ${className}`.trim()}>
      <img
        src={resolvedSrc}
        alt={alt}
        className="w-100 h-100 nexacart-media-img"
        onError={() => setHasError(true)}
      />
    </div>
  );
}

export default ProductImage;
