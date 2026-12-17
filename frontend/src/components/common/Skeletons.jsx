/**
 * General rectangular skeleton placeholder block.
 */
export function SkeletonBlock({
  width = '100%',
  height = '1rem',
  rounded = false,
  circle = false,
  className = '',
  style = {},
}) {
  const radiusStyle = circle
    ? { borderRadius: '9999px' }
    : rounded
      ? { borderRadius: 'var(--nxc-radius-md)' }
      : {};

  return (
    <span
      className={`nxc-skeleton ${className}`.trim()}
      aria-hidden="true"
      style={{
        width,
        height,
        ...radiusStyle,
        ...style,
      }}
    />
  );
}

/**
 * Multi-line text skeleton placeholder.
 */
export function SkeletonText({ lines = 3, className = '' }) {
  const safeLines = Math.max(1, Number(lines) || 1);
  return (
    <div className={`d-flex flex-column gap-2 ${className}`.trim()} aria-hidden="true">
      {Array.from({ length: safeLines }).map((_, index) => {
        const isLast = safeLines > 1 && index === safeLines - 1;
        return (
          <SkeletonBlock
            key={index}
            height="0.875rem"
            width={isLast ? '72%' : '100%'}
          />
        );
      })}
    </div>
  );
}

/**
 * Skeleton placeholder matching ProductCard dimensions.
 */
export function ProductCardSkeleton() {
  return (
    <div className="card h-100 nxc-card border-0 shadow-sm" aria-hidden="true">
      <div className="nxc-media-card rounded-top">
        <SkeletonBlock width="100%" height="100%" />
      </div>
      <div className="card-body d-flex flex-column p-3 gap-2">
        <div className="d-flex justify-content-between align-items-center gap-2">
          <SkeletonBlock width="4.5rem" height="1.25rem" rounded />
          <SkeletonBlock width="4rem" height="1.25rem" rounded />
        </div>
        <SkeletonBlock width="35%" height="0.75rem" />
        <SkeletonBlock width="90%" height="1.125rem" />
        <SkeletonBlock width="65%" height="1.125rem" />
        <div className="mt-auto pt-2 d-flex flex-column gap-2">
          <SkeletonBlock width="50%" height="1.5rem" />
          <SkeletonBlock width="100%" height="2.25rem" rounded />
          <SkeletonBlock width="100%" height="2.25rem" rounded />
        </div>
      </div>
    </div>
  );
}

/**
 * Skeleton placeholder matching Category card dimensions.
 */
export function CategoryCardSkeleton() {
  return (
    <div className="card h-100 nxc-card border-0 shadow-sm" aria-hidden="true">
      <div className="nxc-media-category rounded-top">
        <SkeletonBlock width="100%" height="100%" />
      </div>
      <div className="card-body p-3 d-flex flex-column gap-2">
        <SkeletonBlock width="65%" height="1.125rem" />
        <SkeletonBlock width="90%" height="0.875rem" />
      </div>
    </div>
  );
}

/**
 * Responsive product grid skeleton wrapper with accessible status label.
 */
export function ProductGridSkeleton({
  count = 4,
  columnsClass = 'row row-cols-1 row-cols-sm-2 row-cols-lg-4 g-4',
  statusLabel = 'Loading products...',
}) {
  return (
    <div role="status" aria-live="polite">
      <span className="visually-hidden">{statusLabel}</span>
      <div className={columnsClass}>
        {Array.from({ length: count }).map((_, index) => (
          <div className="col" key={index}>
            <ProductCardSkeleton />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Responsive category grid skeleton wrapper with accessible status label.
 */
export function CategoryGridSkeleton({
  count = 4,
  columnsClass = 'row row-cols-1 row-cols-sm-2 row-cols-md-3 row-cols-lg-4 g-3',
  statusLabel = 'Loading categories...',
}) {
  return (
    <div role="status" aria-live="polite">
      <span className="visually-hidden">{statusLabel}</span>
      <div className={columnsClass}>
        {Array.from({ length: count }).map((_, index) => (
          <div className="col" key={index}>
            <CategoryCardSkeleton />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Attractive page-level Suspense fallback rendered while lazy route chunks load.
 */
export function RouteFallback({ label = 'Loading page...' }) {
  return (
    <div className="nxc-card p-4 p-md-5" role="status" aria-live="polite">
      <span className="visually-hidden">{label}</span>
      <div className="d-flex flex-column gap-4">
        <div className="d-flex flex-column gap-2">
          <SkeletonBlock width="8rem" height="1.25rem" rounded />
          <SkeletonBlock width="min(24rem, 75%)" height="2rem" rounded />
          <SkeletonBlock width="min(34rem, 90%)" height="1rem" />
        </div>
        <div className="row g-3">
          <div className="col-12 col-md-8">
            <SkeletonBlock width="100%" height="12rem" rounded />
          </div>
          <div className="col-12 col-md-4">
            <SkeletonText lines={5} />
          </div>
        </div>
      </div>
    </div>
  );
}
