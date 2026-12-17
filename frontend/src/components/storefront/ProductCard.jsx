import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useCart } from '../../hooks/useCart';
import { formatPrice, getDiscountPercentage } from '../../utils/formatters';
import { CartIcon, CheckIcon, ChevronIcon } from '../common/Icons';
import ProductImage from '../common/ProductImage';

function ProductCard({ product }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated } = useAuth();
  const { addItem } = useCart();

  const [isAdding, setIsAdding] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const discountPct = getDiscountPercentage(product.price, product.original_price);
  const savingsAmount =
    discountPct !== null
      ? Number(product.original_price) - Number(product.price)
      : null;
  const inStock = Number(product.stock_quantity) > 0;
  const isAvailable = product.is_active !== false && inStock;

  async function handleQuickAdd() {
    if (!isAvailable) return;

    if (!isAuthenticated) {
      navigate('/login', { state: { from: location } });
      return;
    }

    setIsAdding(true);
    setFeedback(null);
    try {
      await addItem(product.id, 1);
      setFeedback({ type: 'success', text: 'Added to cart.' });
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err?.message || 'Unable to add item to cart.',
      });
    } finally {
      setIsAdding(false);
    }
  }

  return (
    <article className="card h-100 nxc-product-card">
      <Link
        to={`/products/${product.id}`}
        className="nxc-product-media-wrap text-decoration-none"
        aria-label={`View ${product.name}`}
      >
        {discountPct !== null && (
          <span className="nxc-card-badge-discount">{discountPct}% off</span>
        )}
        <span
          className={`nxc-badge nxc-card-badge-stock ${
            isAvailable ? 'nxc-badge-success' : 'nxc-badge-danger'
          }`}
        >
          {isAvailable ? 'In Stock' : 'Out of Stock'}
        </span>
        <ProductImage
          src={product.image}
          alt={product.name}
          fallbackLabel={product.brand || 'Product image'}
          size="card"
        />
      </Link>

      <div className="card-body d-flex flex-column p-3">
        <div className="d-flex align-items-center flex-wrap gap-1 mb-1 nxc-caption">
          {product.brand && (
            <span className="fw-semibold text-uppercase">{product.brand}</span>
          )}
          {product.brand && product.category?.name && (
            <span aria-hidden="true">&middot;</span>
          )}
          <span>{product.category?.name || 'Catalog'}</span>
        </div>

        <h3 className="h6 mb-2">
          <Link
            to={`/products/${product.id}`}
            className="text-decoration-none nxc-product-title"
          >
            {product.name}
          </Link>
        </h3>

        <div className="mt-auto pt-2 border-top">
          <div className="d-flex justify-content-between align-items-end gap-2 mb-2">
            <div>
              <div className="d-flex align-items-baseline flex-wrap gap-2">
                <span className="fs-5 fw-bold text-dark nxc-tabular-nums">
                  {formatPrice(product.price)}
                </span>
                {discountPct !== null && (
                  <span className="small text-muted text-decoration-line-through nxc-tabular-nums">
                    {formatPrice(product.original_price)}
                  </span>
                )}
              </div>
              {savingsAmount !== null && savingsAmount > 0 && (
                <div className="nxc-savings-text nxc-tabular-nums">
                  Save {formatPrice(savingsAmount)}
                </div>
              )}
            </div>

            <Link
              to={`/products/${product.id}`}
              className="small fw-semibold text-decoration-none d-inline-flex align-items-center gap-1 flex-shrink-0"
              style={{ color: 'var(--nxc-primary)' }}
            >
              <span>View Details</span>
              <ChevronIcon direction="right" size={13} />
            </Link>
          </div>

          {feedback && (
            <div
              className={`small mb-2 d-flex align-items-center gap-1 ${
                feedback.type === 'success' ? 'text-success' : 'text-danger'
              }`}
              role="status"
            >
              {feedback.type === 'success' && <CheckIcon size={14} />}
              <span>{feedback.text}</span>
            </div>
          )}

          <button
            type="button"
            className="nxc-btn nxc-btn-primary w-100"
            disabled={!isAvailable || isAdding}
            onClick={handleQuickAdd}
          >
            <CartIcon size={16} />
            <span>
              {isAdding
                ? 'Adding...'
                : isAvailable
                ? 'Add to Cart'
                : 'Out of Stock'}
            </span>
          </button>
        </div>
      </div>
    </article>
  );
}

export default ProductCard;
