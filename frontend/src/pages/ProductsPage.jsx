import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CloseIcon,
  PackageIcon,
  SearchIcon,
} from '../components/common/Icons';
import PageHeader from '../components/common/PageHeader';
import { ProductGridSkeleton } from '../components/common/Skeletons';
import ProductCard from '../components/storefront/ProductCard';
import { getCategories } from '../services/categoryService';
import { getProducts } from '../services/productService';

const SORT_OPTIONS = [
  { value: '-created_at', label: 'Newest Arrivals' },
  { value: 'price', label: 'Price: Low to High' },
  { value: '-price', label: 'Price: High to Low' },
];

function ProductsPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const urlSearch = searchParams.get('search') || '';
  const urlCategory = searchParams.get('category') || '';
  const urlMinPrice = searchParams.get('min_price') || '';
  const urlMaxPrice = searchParams.get('max_price') || '';
  const urlOrdering = searchParams.get('ordering') || '-created_at';

  const [searchInput, setSearchInput] = useState(urlSearch);
  const [minPriceInput, setMinPriceInput] = useState(urlMinPrice);
  const [maxPriceInput, setMaxPriceInput] = useState(urlMaxPrice);
  const [priceValidationError, setPriceValidationError] = useState('');
  const [isMobileFiltersOpen, setIsMobileFiltersOpen] = useState(false);

  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [isLoadingProducts, setIsLoadingProducts] = useState(true);
  const [productsError, setProductsError] = useState('');

  // Keep controlled inputs synchronized when URL query params change externally (e.g. Navbar links).
  useEffect(() => {
    setSearchInput(urlSearch);
  }, [urlSearch]);

  useEffect(() => {
    setMinPriceInput(urlMinPrice);
    setMaxPriceInput(urlMaxPrice);
  }, [urlMinPrice, urlMaxPrice]);

  useEffect(() => {
    let isMounted = true;
    getCategories()
      .then((list) => {
        if (isMounted) setCategories(list);
      })
      .catch(() => {
        if (isMounted) setCategories([]);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  const updateQueryParams = useCallback(
    (updates) => {
      const next = new URLSearchParams(searchParams);
      for (const [key, value] of Object.entries(updates)) {
        const trimmed = String(value ?? '').trim();
        if (trimmed) {
          next.set(key, trimmed);
        } else {
          next.delete(key);
        }
      }
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  // Debounce live search typing so we never fire a request on every keystroke.
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === urlSearch) {
      return undefined;
    }
    const timerId = window.setTimeout(() => {
      updateQueryParams({ search: trimmed });
    }, 350);
    return () => window.clearTimeout(timerId);
  }, [searchInput, urlSearch, updateQueryParams]);

  const loadProducts = useCallback(async () => {
    setIsLoadingProducts(true);
    setProductsError('');
    try {
      const items = await getProducts({
        search: urlSearch,
        category: urlCategory,
        minPrice: urlMinPrice,
        maxPrice: urlMaxPrice,
        ordering: urlOrdering,
      });
      setProducts(items);
    } catch (err) {
      setProductsError(err?.message || 'Failed to load products. Please try again.');
    } finally {
      setIsLoadingProducts(false);
    }
  }, [urlSearch, urlCategory, urlMinPrice, urlMaxPrice, urlOrdering]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  function handleSearchSubmit(event) {
    event.preventDefault();
    updateQueryParams({ search: searchInput });
  }

  function handleClearSearch() {
    setSearchInput('');
    updateQueryParams({ search: '' });
  }

  function handlePriceFilterSubmit(event) {
    event.preventDefault();
    setPriceValidationError('');

    const minStr = minPriceInput.trim();
    const maxStr = maxPriceInput.trim();
    const minVal = minStr === '' ? null : Number(minStr);
    const maxVal = maxStr === '' ? null : Number(maxStr);

    if (
      (minVal !== null && (!Number.isFinite(minVal) || minVal < 0)) ||
      (maxVal !== null && (!Number.isFinite(maxVal) || maxVal < 0))
    ) {
      setPriceValidationError('Price values must be zero or greater.');
      return;
    }

    if (minVal !== null && maxVal !== null && minVal > maxVal) {
      setPriceValidationError('Minimum price cannot exceed maximum price.');
      return;
    }

    updateQueryParams({
      min_price: minStr,
      max_price: maxStr,
    });
  }

  function handleResetFilters() {
    setSearchInput('');
    setMinPriceInput('');
    setMaxPriceInput('');
    setPriceValidationError('');
    setSearchParams({}, { replace: true });
  }

  const activeCategoryName =
    categories.find((cat) => String(cat.id) === String(urlCategory))?.name ||
    (urlCategory ? `Category #${urlCategory}` : '');

  const hasActiveFilters = Boolean(
    urlSearch || urlCategory || urlMinPrice || urlMaxPrice || urlOrdering !== '-created_at'
  );

  return (
    <div>
      <PageHeader
        eyebrow="Electronics Storefront"
        title="Product Catalog"
        subtitle="Explore verified electronics and accessories, filter by category or INR budget, and inspect detailed specifications."
        actions={
          !isLoadingProducts && !productsError ? (
            <span className="nxc-badge nxc-badge-neutral nxc-tabular-nums">
              {products.length} {products.length === 1 ? 'Product' : 'Products'}
            </span>
          ) : null
        }
      />

      {/* Search, Filter & Sort Toolbar */}
      <section className="nxc-filter-toolbar p-3 p-md-4 mb-4" aria-label="Catalog filters">
        <div className="row g-3 align-items-end">
          <div className="col-12 col-md-7 col-lg-5">
            <form onSubmit={handleSearchSubmit}>
              <label htmlFor="catalog-search" className="form-label small fw-semibold mb-1">
                Search by Product or Brand
              </label>
              <div className="input-group">
                <span className="input-group-text bg-white text-muted border-end-0">
                  <SearchIcon size={16} />
                </span>
                <input
                  id="catalog-search"
                  type="search"
                  className="form-control border-start-0"
                  placeholder="Search e.g. HP, Samsung, Laptop..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
                {searchInput && (
                  <button
                    type="button"
                    className="btn btn-outline-secondary"
                    onClick={handleClearSearch}
                    aria-label="Clear search"
                  >
                    <CloseIcon size={15} />
                  </button>
                )}
                <button type="submit" className="nxc-btn nxc-btn-primary">
                  Search
                </button>
              </div>
            </form>
          </div>

          <div className="col-12 col-md-5 d-md-none">
            <button
              type="button"
              className="nxc-btn nxc-btn-secondary w-100 justify-content-between"
              aria-expanded={isMobileFiltersOpen}
              aria-controls="catalog-filter-controls"
              onClick={() => setIsMobileFiltersOpen((prev) => !prev)}
            >
              <span>{isMobileFiltersOpen ? 'Hide Filters' : 'Filter & Sort'}</span>
              {hasActiveFilters && (
                <span className="nxc-badge nxc-badge-primary">Active</span>
              )}
            </button>
          </div>

          <div
            id="catalog-filter-controls"
            className={`col-12 col-lg-7 collapse d-md-block ${
              isMobileFiltersOpen ? 'show' : ''
            }`}
          >
            <div className="row g-3 align-items-end">
              <div className="col-12 col-sm-6">
                <label htmlFor="catalog-category" className="form-label small fw-semibold mb-1">
                  Category
                </label>
                <select
                  id="catalog-category"
                  className="form-select nxc-input"
                  value={urlCategory}
                  onChange={(e) => updateQueryParams({ category: e.target.value })}
                >
                  <option value="">All Categories</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={String(cat.id)}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-12 col-sm-6">
                <label htmlFor="catalog-sort" className="form-label small fw-semibold mb-1">
                  Sort By
                </label>
                <select
                  id="catalog-sort"
                  className="form-select nxc-input"
                  value={urlOrdering}
                  onChange={(e) => updateQueryParams({ ordering: e.target.value })}
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Price Range & Reset Row */}
        <div className={`collapse d-md-block ${isMobileFiltersOpen ? 'show' : ''}`}>
          <form
            onSubmit={handlePriceFilterSubmit}
            className="row g-2 align-items-end mt-3 pt-3 border-top"
          >
            <div className="col-6 col-sm-4 col-md-3 col-lg-2">
              <label htmlFor="catalog-min-price" className="form-label small text-muted mb-1">
                Min Price (INR)
              </label>
              <input
                id="catalog-min-price"
                type="number"
                min="0"
                step="1"
                className="form-control form-control-sm"
                placeholder="0"
                value={minPriceInput}
                onChange={(e) => setMinPriceInput(e.target.value)}
              />
            </div>

            <div className="col-6 col-sm-4 col-md-3 col-lg-2">
              <label htmlFor="catalog-max-price" className="form-label small text-muted mb-1">
                Max Price (INR)
              </label>
              <input
                id="catalog-max-price"
                type="number"
                min="0"
                step="1"
                className="form-control form-control-sm"
                placeholder="Any"
                value={maxPriceInput}
                onChange={(e) => setMaxPriceInput(e.target.value)}
              />
            </div>

            <div className="col-12 col-sm-4 col-md-6 col-lg-8 d-flex flex-wrap gap-2">
              <button type="submit" className="btn btn-outline-primary btn-sm px-3">
                Apply Price Filter
              </button>
              {hasActiveFilters && (
                <button
                  type="button"
                  className="btn btn-outline-secondary btn-sm px-3"
                  onClick={handleResetFilters}
                >
                  Reset All Filters
                </button>
              )}
            </div>

            {priceValidationError && (
              <div className="col-12">
                <div className="text-danger small mt-1" role="alert">
                  {priceValidationError}
                </div>
              </div>
            )}
          </form>

          {hasActiveFilters && (
            <div className="d-flex flex-wrap align-items-center gap-2 mt-3 pt-3 border-top">
              <span className="nxc-caption fw-semibold me-1">Active Filters:</span>
              {urlSearch && (
                <button
                  type="button"
                  className="nxc-filter-chip"
                  onClick={handleClearSearch}
                >
                  <span>Search: &ldquo;{urlSearch}&rdquo;</span>
                  <CloseIcon size={12} />
                </button>
              )}
              {urlCategory && (
                <button
                  type="button"
                  className="nxc-filter-chip"
                  onClick={() => updateQueryParams({ category: '' })}
                >
                  <span>Category: {activeCategoryName}</span>
                  <CloseIcon size={12} />
                </button>
              )}
              {(urlMinPrice || urlMaxPrice) && (
                <button
                  type="button"
                  className="nxc-filter-chip"
                  onClick={() => {
                    setMinPriceInput('');
                    setMaxPriceInput('');
                    updateQueryParams({ min_price: '', max_price: '' });
                  }}
                >
                  <span>
                    Price: {urlMinPrice || '0'} &ndash; {urlMaxPrice || 'Any'}
                  </span>
                  <CloseIcon size={12} />
                </button>
              )}
              {urlOrdering !== '-created_at' && (
                <button
                  type="button"
                  className="nxc-filter-chip"
                  onClick={() => updateQueryParams({ ordering: '-created_at' })}
                >
                  <span>
                    Sort:{' '}
                    {SORT_OPTIONS.find((opt) => opt.value === urlOrdering)?.label ||
                      urlOrdering}
                  </span>
                  <CloseIcon size={12} />
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Results Header */}
      {!isLoadingProducts && !productsError && (
        <div className="d-flex justify-content-between align-items-center mb-3">
          <span className="text-muted small">
            Showing <strong className="text-dark nxc-tabular-nums">{products.length}</strong>{' '}
            {products.length === 1 ? 'product' : 'products'}
          </span>
        </div>
      )}

      {/* Results Content */}
      {isLoadingProducts ? (
        <ProductGridSkeleton
          count={8}
          columnsClass="row row-cols-1 row-cols-sm-2 row-cols-lg-3 row-cols-xl-4 g-4"
          statusLabel="Loading products..."
        />
      ) : productsError ? (
        <div
          className="alert alert-danger d-flex flex-column flex-sm-row justify-content-between align-items-sm-center gap-2"
          role="alert"
        >
          <span>{productsError}</span>
          <button type="button" className="btn btn-outline-danger btn-sm" onClick={loadProducts}>
            Retry
          </button>
        </div>
      ) : products.length === 0 ? (
        <div className="nxc-card p-5 text-center">
          <div className="d-inline-flex align-items-center justify-content-center rounded-circle p-3 mb-3 bg-light text-muted">
            <PackageIcon size={32} />
          </div>
          <h2 className="h5 nxc-heading mb-2">No Products Found</h2>
          <p className="text-muted mb-4" style={{ maxWidth: '42ch', marginInline: 'auto' }}>
            No active products matched your current search or filter criteria. Try broadening
            your price range or clearing active filters.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              className="nxc-btn nxc-btn-primary btn-sm"
              onClick={handleResetFilters}
            >
              Clear Search &amp; Filters
            </button>
          )}
        </div>
      ) : (
        <div className="row row-cols-1 row-cols-sm-2 row-cols-lg-3 row-cols-xl-4 g-4">
          {products.map((product) => (
            <div className="col" key={product.id}>
              <ProductCard product={product} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default ProductsPage;
