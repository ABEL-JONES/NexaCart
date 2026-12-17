import { Link } from 'react-router-dom';
import { formatPrice, getDiscountPercentage } from '../../utils/formatters';
import { ChevronIcon } from '../common/Icons';
import ProductImage from '../common/ProductImage';

function AssistantProductCard({ product }) {
  if (!product || !product.id) return null;

  const inStock = Number(product.stock_quantity) > 0;
  const isAvailable = product.is_active !== false && inStock;
  const categoryName = product.category?.name || '';
  const discountPct = getDiscountPercentage(product.price, product.original_price);

  return (
    <article className="nxc-assistant-product-card position-relative">
      <div className="d-flex align-items-start gap-3">
        <ProductImage
          src={product.image}
          alt={product.name}
          fallbackLabel={product.brand || product.name}
          size="thumb-md"
          className="rounded-3 border bg-white"
        />

        <div className="flex-grow-1 min-w-0 d-flex flex-column gap-1">
          {(product.brand || categoryName) && (
            <div className="d-flex align-items-center flex-wrap gap-1 nxc-caption">
              {product.brand && (
                <span className="fw-semibold text-uppercase">{product.brand}</span>
              )}
              {product.brand && categoryName && <span aria-hidden="true">&middot;</span>}
              {categoryName && <span>{categoryName}</span>}
            </div>
          )}

          <h4 className="small fw-semibold text-dark nxc-line-clamp-2 mb-0">
            {product.name}
          </h4>

          <div className="d-flex align-items-baseline flex-wrap gap-2 mt-1">
            <span className="fw-bold text-dark nxc-tabular-nums">
              {formatPrice(product.price)}
            </span>
            {discountPct !== null && (
              <span className="nxc-caption text-decoration-line-through nxc-tabular-nums">
                {formatPrice(product.original_price)}
              </span>
            )}
          </div>

          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 pt-1 mt-1">
            <span
              className={`nxc-badge ${
                isAvailable ? 'nxc-badge-success' : 'nxc-badge-danger'
              }`}
            >
              {isAvailable ? 'In Stock' : 'Out of Stock'}
            </span>

            <Link
              to={`/products/${product.id}`}
              className="nxc-btn nxc-btn-primary btn-sm stretched-link"
              style={{
                minHeight: '2rem',
                padding: '0.3rem 0.7rem',
                fontSize: '0.78rem',
              }}
            >
              <span>View Product</span>
              <ChevronIcon direction="right" size={13} />
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}

export default AssistantProductCard;
