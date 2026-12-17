import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  CartIcon,
  CheckIcon,
  PackageIcon,
  SparklesIcon,
} from '../components/common/Icons';
import ProductImage from '../components/common/ProductImage';
import { SkeletonBlock, SkeletonText } from '../components/common/Skeletons';
import { useAuth } from '../hooks/useAuth';
import { useCart } from '../hooks/useCart';
import { getProductById } from '../services/productService';
import { formatPrice, getDiscountPercentage } from '../utils/formatters';

function ProductDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated } = useAuth();
  const { addItem } = useCart();

  const [product, setProduct] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  const [quantity, setQuantity] = useState(1);
  const [isAddingToCart, setIsAddingToCart] = useState(false);
  const [cartFeedback, setCartFeedback] = useState(null);

  useEffect(() => {
    let isMounted = true;

    async function loadProduct() {
      if (!id || !/^\d+$/.test(String(id))) {
        setErrorMessage('Invalid product identifier.');
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setErrorMessage('');
      setCartFeedback(null);
      setQuantity(1);

      try {
        const data = await getProductById(id);
        if (isMounted) {
          setProduct(data);
        }
      } catch (err) {
        if (isMounted) {
          if (err?.status === 404) {
            setErrorMessage('This product could not be found or is no longer available.');
          } else {
            setErrorMessage(err?.message || 'Failed to load product details.');
          }
          setProduct(null);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    loadProduct();
    return () => {
      isMounted = false;
    };
  }, [id]);

  if (isLoading) {
    return (
      <div className="nxc-card p-4 p-md-5" role="status" aria-live="polite">
        <span className="visually-hidden">Loading product details...</span>
        <div className="row g-4 align-items-start">
          <div className="col-12 col-md-5">
            <SkeletonBlock width="100%" height="360px" rounded />
          </div>
          <div className="col-12 col-md-7 d-flex flex-column gap-3">
            <SkeletonBlock width="40%" height="1.25rem" rounded />
            <SkeletonBlock width="75%" height="2.25rem" rounded />
            <SkeletonBlock width="35%" height="2rem" rounded />
            <SkeletonText lines={4} />
            <SkeletonBlock width="100%" height="9rem" rounded />
          </div>
        </div>
      </div>
    );
  }

  if (errorMessage || !product) {
    return (
      <div className="nxc-card p-4 p-md-5 text-center">
        <div className="d-inline-flex align-items-center justify-content-center rounded-circle p-3 mb-3 bg-light text-muted">
          <PackageIcon size={32} />
        </div>
        <h1 className="h4 nxc-heading mb-2">Product Unavailable</h1>
        <p className="text-muted mb-4">{errorMessage || 'Product could not be loaded.'}</p>
        <Link to="/products" className="nxc-btn nxc-btn-primary">
          Back to Products
        </Link>
      </div>
    );
  }

  const discountPct = getDiscountPercentage(product.price, product.original_price);
  const savingsAmount =
    discountPct !== null
      ? Number(product.original_price) - Number(product.price)
      : null;
  const stockQty = Number(product.stock_quantity ?? 0);
  const isAvailable = product.is_active !== false && stockQty > 0;
  const specsEntries =
    product.specifications &&
    typeof product.specifications === 'object' &&
    !Array.isArray(product.specifications)
      ? Object.entries(product.specifications)
      : [];

  function handleQuantityInputChange(event) {
    const raw = Number(event.target.value);
    if (!Number.isFinite(raw)) {
      setQuantity(1);
      return;
    }
    const clamped = Math.max(1, Math.min(Math.floor(raw), Math.max(stockQty, 1)));
    setQuantity(clamped);
    setCartFeedback(null);
  }

  async function handleAddToCart() {
    if (!isAvailable) return;

    if (!isAuthenticated) {
      navigate('/login', { state: { from: location } });
      return;
    }

    if (quantity < 1 || quantity > stockQty) {
      setCartFeedback({
        type: 'danger',
        message: `Please select a quantity between 1 and ${stockQty}.`,
      });
      return;
    }

    setIsAddingToCart(true);
    setCartFeedback(null);

    try {
      await addItem(product.id, quantity);
      setCartFeedback({
        type: 'success',
        message: `Added ${quantity} unit(s) of "${product.name}" to your cart.`,
      });
    } catch (err) {
      setCartFeedback({
        type: 'danger',
        message: err?.message || 'Could not add product to cart.',
      });
    } finally {
      setIsAddingToCart(false);
    }
  }

  return (
    <div className="d-flex flex-column gap-4">
      {/* Breadcrumb Navigation */}
      <nav aria-label="breadcrumb">
        <ol className="breadcrumb small mb-0">
          <li className="breadcrumb-item">
            <Link to="/" className="text-decoration-none">
              Home
            </Link>
          </li>
          <li className="breadcrumb-item">
            <Link to="/products" className="text-decoration-none">
              Products
            </Link>
          </li>
          {product.category?.id && (
            <li className="breadcrumb-item">
              <Link
                to={`/products?category=${product.category.id}`}
                className="text-decoration-none"
              >
                {product.category.name}
              </Link>
            </li>
          )}
          <li className="breadcrumb-item active" aria-current="page">
            {product.name}
          </li>
        </ol>
      </nav>

      {/* Product Overview & Buy Box */}
      <div className="nxc-card p-3 p-md-4">
        <div className="row g-4 align-items-start">
          <div className="col-12 col-lg-5">
            <div className="nxc-detail-gallery position-relative">
              {discountPct !== null && (
                <span className="nxc-card-badge-discount">{discountPct}% off</span>
              )}
              <ProductImage
                src={product.image}
                alt={product.name}
                fallbackLabel={product.name}
                size="detail"
              />
            </div>
          </div>

          <div className="col-12 col-lg-7">
            <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
              {product.brand && (
                <span className="nxc-label">{product.brand}</span>
              )}
              {product.brand && product.category?.name && (
                <span className="text-muted small" aria-hidden="true">
                  &middot;
                </span>
              )}
              {product.category?.name && (
                <Link
                  to={`/products?category=${product.category.id}`}
                  className="nxc-badge nxc-badge-primary text-decoration-none"
                >
                  {product.category.name}
                </Link>
              )}
              <span
                className={`nxc-badge ${
                  isAvailable ? 'nxc-badge-success' : 'nxc-badge-danger'
                }`}
              >
                {product.is_active === false
                  ? 'Unavailable'
                  : stockQty > 0
                  ? `In Stock (${stockQty} available)`
                  : 'Out of Stock'}
              </span>
            </div>

            <h1 className="h2 nxc-heading mb-3">{product.name}</h1>

            <p className="text-muted mb-4" style={{ lineHeight: 1.65 }}>
              {product.description}
            </p>

            {/* Purchase Panel / Buy Box */}
            <div className="nxc-buy-box">
              <div className="d-flex flex-wrap align-items-baseline gap-3 mb-1">
                <span className="fs-2 fw-bold text-dark nxc-tabular-nums">
                  {formatPrice(product.price)}
                </span>
                {discountPct !== null && (
                  <>
                    <span className="fs-5 text-muted text-decoration-line-through nxc-tabular-nums">
                      {formatPrice(product.original_price)}
                    </span>
                    <span className="nxc-badge nxc-badge-primary">{discountPct}% off</span>
                  </>
                )}
              </div>

              {savingsAmount !== null && savingsAmount > 0 && (
                <div className="nxc-savings-text nxc-tabular-nums mb-3">
                  You save {formatPrice(savingsAmount)} on MRP
                </div>
              )}

              {isAvailable && (
                <div className="mb-3 pt-2">
                  <label htmlFor="detail-quantity" className="form-label small fw-semibold mb-2">
                    Quantity
                  </label>
                  <div className="d-flex align-items-center gap-3">
                    <div className="nxc-qty-stepper">
                      <button
                        type="button"
                        className="nxc-qty-btn"
                        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                        disabled={isAddingToCart || quantity <= 1}
                        aria-label="Decrease quantity"
                      >
                        -
                      </button>
                      <input
                        id="detail-quantity"
                        type="number"
                        min={1}
                        max={stockQty}
                        className="nxc-qty-input nxc-tabular-nums"
                        value={quantity}
                        onChange={handleQuantityInputChange}
                        disabled={isAddingToCart}
                      />
                      <button
                        type="button"
                        className="nxc-qty-btn"
                        onClick={() => setQuantity((q) => Math.min(stockQty, q + 1))}
                        disabled={isAddingToCart || quantity >= stockQty}
                        aria-label="Increase quantity"
                      >
                        +
                      </button>
                    </div>
                    <span className="nxc-caption nxc-tabular-nums">
                      {stockQty} unit{stockQty === 1 ? '' : 's'} ready to order
                    </span>
                  </div>
                </div>
              )}

              <div className="d-flex flex-column flex-sm-row gap-2 pt-2">
                <button
                  type="button"
                  className="nxc-btn nxc-btn-primary flex-grow-1 py-2 px-4"
                  disabled={!isAvailable || isAddingToCart}
                  onClick={handleAddToCart}
                >
                  {isAddingToCart ? (
                    <>
                      <span
                        className="spinner-border spinner-border-sm"
                        role="status"
                        aria-hidden="true"
                      />
                      <span>Adding to Cart...</span>
                    </>
                  ) : (
                    <>
                      <CartIcon size={17} />
                      <span>{isAvailable ? 'Add to Cart' : 'Out of Stock'}</span>
                    </>
                  )}
                </button>

                <Link
                  to={`/assistant?product=${product.id}`}
                  className="nxc-btn nxc-btn-accent py-2 px-4"
                >
                  <SparklesIcon size={17} className="text-info" />
                  <span>
                    Ask NexaCart AI
                    <span className="visually-hidden">
                      {' '}
                      — Ask AI about product knowledge
                    </span>
                  </span>
                </Link>
              </div>

              <div className="d-flex flex-wrap gap-3 pt-3 mt-3 border-top nxc-caption">
                <span className="d-inline-flex align-items-center gap-1">
                  <CheckIcon size={14} className="text-success" />
                  <span>Cash on Delivery available at checkout</span>
                </span>
                <span className="d-inline-flex align-items-center gap-1">
                  <SparklesIcon size={14} className="text-primary" />
                  <span>Documentation-backed product answers</span>
                </span>
              </div>

              {cartFeedback && (
                <div
                  className={`alert alert-${cartFeedback.type} d-flex flex-wrap justify-content-between align-items-center gap-2 py-2 px-3 small mt-3 mb-0`}
                  role={cartFeedback.type === 'danger' ? 'alert' : 'status'}
                >
                  <span>{cartFeedback.message}</span>
                  {cartFeedback.type === 'success' && (
                    <Link to="/cart" className="btn btn-sm btn-success">
                      View Cart
                    </Link>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Specifications & Additional Product Information */}
      <div className="row g-4">
        <div className="col-12 col-lg-7">
          <div className="nxc-card p-4 h-100">
            <h2 className="h5 nxc-heading mb-3">Technical Specifications</h2>
            {specsEntries.length > 0 ? (
              <dl className="nxc-spec-list border rounded-3 overflow-hidden">
                {specsEntries.map(([key, value]) => (
                  <div className="nxc-spec-row" key={key}>
                    <dt className="text-capitalize text-muted fw-semibold mb-0">
                      {key.replace(/_/g, ' ')}
                    </dt>
                    <dd className="text-dark fw-medium mb-0">
                      {typeof value === 'boolean'
                        ? value
                          ? 'Yes'
                          : 'No'
                        : typeof value === 'object' && value !== null
                        ? JSON.stringify(value)
                        : String(value)}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-muted small mb-0">
                No structured specifications listed for this product.
              </p>
            )}
          </div>
        </div>

        <div className="col-12 col-lg-5">
          <div className="nxc-card p-4 h-100 d-flex flex-column gap-3">
            <h2 className="h5 nxc-heading mb-0">Warranty, Compatibility &amp; Usage</h2>

            <div className="p-3 rounded-3 bg-light border">
              <h3 className="nxc-label mb-1">Warranty</h3>
              <p className="text-dark small mb-0">
                {product.warranty?.trim() || 'Not specified.'}
              </p>
            </div>

            <div className="p-3 rounded-3 bg-light border">
              <h3 className="nxc-label mb-1">Compatibility</h3>
              <p className="text-dark small mb-0">
                {product.compatibility?.trim() || 'Not specified.'}
              </p>
            </div>

            <div className="p-3 rounded-3 bg-light border">
              <h3 className="nxc-label mb-1">Usage Instructions</h3>
              <p className="text-dark small mb-0">
                {product.usage_instructions?.trim() || 'Not specified.'}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default ProductDetailPage;
