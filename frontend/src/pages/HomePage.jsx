import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckIcon,
  ChevronIcon,
  PackageIcon,
  SparklesIcon,
} from '../components/common/Icons';
import ProductImage from '../components/common/ProductImage';
import {
  CategoryGridSkeleton,
  ProductGridSkeleton,
} from '../components/common/Skeletons';
import ProductCard from '../components/storefront/ProductCard';
import { getCategories } from '../services/categoryService';
import { getProducts } from '../services/productService';

const FEATURED_PRODUCT_LIMIT = 4;

function HomePage() {
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState('');
  const [productsError, setProductsError] = useState('');

  useEffect(() => {
    let isMounted = true;

    async function loadStorefrontData() {
      setIsLoading(true);
      setCategoriesError('');
      setProductsError('');

      const [catResult, prodResult] = await Promise.allSettled([
        getCategories(),
        getProducts({ ordering: '-created_at' }),
      ]);

      if (!isMounted) return;

      if (catResult.status === 'fulfilled') {
        setCategories(catResult.value);
      } else {
        setCategoriesError(
          catResult.reason?.message || 'Unable to load product categories right now.'
        );
      }

      if (prodResult.status === 'fulfilled') {
        setProducts(prodResult.value.slice(0, FEATURED_PRODUCT_LIMIT));
      } else {
        setProductsError(
          prodResult.reason?.message || 'Unable to load products right now.'
        );
      }

      setIsLoading(false);
    }

    loadStorefrontData();
    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <div className="d-flex flex-column gap-5">
      {/* Hero Section */}
      <section className="nxc-hero-banner p-4 p-md-5">
        <div className="row align-items-center g-4 position-relative">
          <div className="col-12 col-lg-7">
            <span className="nxc-badge nxc-badge-accent mb-3">
              <SparklesIcon size={14} />
              <span>Smart Electronics &amp; Verified Product Knowledge</span>
            </span>
            <h1
              className="display-5 fw-bold text-white mb-3"
              style={{ letterSpacing: '-0.025em' }}
            >
              Discover Products You&apos;ll Love
            </h1>
            <p className="lead mb-4" style={{ color: '#CBD5E1', maxWidth: '52ch' }}>
              Explore laptops, gadgets, and accessories with transparent specifications,
              verified compatibility details, and instant answers backed by official
              manuals.
            </p>
            <div className="d-flex flex-wrap gap-3 mb-4">
              <Link
                to="/products"
                className="nxc-btn nxc-btn-primary btn-lg px-4 py-2"
              >
                Shop Now
              </Link>
              <Link
                to="/assistant"
                className="nxc-btn nxc-hero-secondary-btn btn-lg px-4 py-2"
              >
                <SparklesIcon size={18} className="text-info" />
                <span>AI Shopping Assistant</span>
              </Link>
            </div>

            <div className="d-flex flex-wrap gap-3 small" style={{ color: '#CBD5E1' }}>
              <span className="d-inline-flex align-items-center gap-1">
                <CheckIcon size={15} className="text-info" />
                <span>Manual-Grounded AI Answers</span>
              </span>
              <span className="d-inline-flex align-items-center gap-1">
                <PackageIcon size={15} className="text-info" />
                <span>Cash on Delivery Checkout</span>
              </span>
            </div>
          </div>

          <div className="col-12 col-lg-5">
            <div className="nxc-hero-panel p-4">
              <h2 className="nxc-label text-info mb-3">Why Shop With NexaCart</h2>
              <ul className="list-unstyled d-flex flex-column gap-3 mb-0">
                <li className="d-flex gap-3 align-items-start">
                  <span className="nxc-hero-feature-icon" aria-hidden="true">
                    <PackageIcon size={18} />
                  </span>
                  <div>
                    <div className="fw-semibold text-white">Curated Electronics Catalog</div>
                    <div className="small" style={{ color: '#CBD5E1' }}>
                      Browse active products filtered by category, brand, stock, and INR pricing.
                    </div>
                  </div>
                </li>
                <li className="d-flex gap-3 align-items-start">
                  <span className="nxc-hero-feature-icon" aria-hidden="true">
                    <CheckIcon size={18} />
                  </span>
                  <div>
                    <div className="fw-semibold text-white">Transparent Specifications</div>
                    <div className="small" style={{ color: '#CBD5E1' }}>
                      Inspect technical specs, warranty coverage, compatibility, and usage details.
                    </div>
                  </div>
                </li>
                <li className="d-flex gap-3 align-items-start">
                  <span className="nxc-hero-feature-icon" aria-hidden="true">
                    <SparklesIcon size={18} />
                  </span>
                  <div>
                    <div className="fw-semibold text-white">Product Knowledge AI</div>
                    <div className="small" style={{ color: '#CBD5E1' }}>
                      Ask natural-language questions answered strictly from uploaded manuals.
                    </div>
                  </div>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Categories Section */}
      <section aria-labelledby="categories-heading">
        <div className="d-flex flex-wrap justify-content-between align-items-end gap-2 mb-4">
          <div>
            <span className="nxc-eyebrow-badge mb-2">Browse by Department</span>
            <h2 id="categories-heading" className="h4 nxc-heading mb-1">
              Shop by Category
            </h2>
            <p className="text-muted small mb-0">
              Jump straight to curated devices and accessories in each category.
            </p>
          </div>
          <Link
            to="/products"
            className="nxc-btn nxc-btn-secondary btn-sm py-2 px-3"
          >
            <span>Browse All Products</span>
            <ChevronIcon direction="right" size={14} />
          </Link>
        </div>

        {isLoading ? (
          <CategoryGridSkeleton count={4} statusLabel="Loading categories..." />
        ) : categoriesError ? (
          <div className="alert alert-warning" role="alert">
            {categoriesError}
          </div>
        ) : categories.length === 0 ? (
          <div className="nxc-card p-5 text-center text-muted">
            No active categories are available yet.
          </div>
        ) : (
          <div className="row row-cols-1 row-cols-sm-2 row-cols-md-3 row-cols-lg-4 g-3">
            {categories.map((category) => (
              <div className="col" key={category.id}>
                <Link
                  to={`/products?category=${category.id}`}
                  className="card h-100 nxc-card nexacart-category-card text-decoration-none text-dark overflow-hidden"
                >
                  <ProductImage
                    src={category.image}
                    alt={category.name}
                    fallbackLabel={category.name}
                    size="category"
                  />
                  <div className="card-body p-3 d-flex flex-column">
                    <h3 className="h6 nxc-heading mb-1">{category.name}</h3>
                    {category.description && (
                      <p className="small text-muted mb-2 nxc-line-clamp-2">
                        {category.description}
                      </p>
                    )}
                    <span className="nxc-category-cta d-inline-flex align-items-center gap-1 mt-auto pt-1">
                      <span>Explore category</span>
                      <ChevronIcon direction="right" size={14} />
                    </span>
                  </div>
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Featured / Latest Products Section */}
      <section aria-labelledby="featured-products-heading">
        <div className="d-flex flex-wrap justify-content-between align-items-end gap-2 mb-4">
          <div>
            <span className="nxc-eyebrow-badge mb-2">Fresh in Store</span>
            <h2 id="featured-products-heading" className="h4 nxc-heading mb-1">
              Latest Arrivals
            </h2>
            <p className="text-muted small mb-0">
              Newest active additions across the NexaCart catalog.
            </p>
          </div>
          <Link
            to="/products"
            className="nxc-btn nxc-btn-secondary btn-sm py-2 px-3"
          >
            <span>View Full Catalog</span>
            <ChevronIcon direction="right" size={14} />
          </Link>
        </div>

        {isLoading ? (
          <ProductGridSkeleton count={4} statusLabel="Loading latest products..." />
        ) : productsError ? (
          <div className="alert alert-danger" role="alert">
            {productsError}
          </div>
        ) : products.length === 0 ? (
          <div className="nxc-card p-5 text-center text-muted">
            No products are currently available in the catalog.
          </div>
        ) : (
          <div className="row row-cols-1 row-cols-sm-2 row-cols-lg-4 g-4">
            {products.map((product) => (
              <div className="col" key={product.id}>
                <ProductCard product={product} />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Promotional / AI Assistant Section */}
      <section className="nxc-ai-promo p-4 p-md-5 shadow-sm">
        <div className="row align-items-center g-4">
          <div className="col-12 col-lg-8">
            <span className="nxc-badge nxc-badge-primary mb-3">
              <SparklesIcon size={14} />
              <span>AI Product Knowledge Assistant</span>
            </span>
            <h2 className="h3 nxc-heading mb-2">
              Have Questions About Compatibility, Warranty, or Specs?
            </h2>
            <p className="text-muted mb-3" style={{ maxWidth: '62ch' }}>
              Chat with the NexaCart AI Assistant to get accurate, page-cited answers
              retrieved directly from uploaded manufacturer manuals and specification sheets.
            </p>
            <div className="d-flex flex-wrap gap-2">
              <span className="nxc-badge nxc-badge-neutral">Specs &amp; Dimensions</span>
              <span className="nxc-badge nxc-badge-neutral">Device Compatibility</span>
              <span className="nxc-badge nxc-badge-neutral">Warranty Terms</span>
              <span className="nxc-badge nxc-badge-neutral">Setup &amp; Usage</span>
            </div>
          </div>
          <div className="col-12 col-lg-4 text-lg-end">
            <Link
              to="/assistant"
              className="nxc-btn nxc-btn-primary btn-lg px-4 py-2"
            >
              <SparklesIcon size={18} />
              <span>Ask AI Assistant</span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

export default HomePage;
