import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CartIcon,
  CheckIcon,
  ChevronIcon,
  TrashIcon,
  WarningIcon,
} from '../components/common/Icons';
import PageHeader from '../components/common/PageHeader';
import ProductImage from '../components/common/ProductImage';
import { SkeletonBlock, SkeletonText } from '../components/common/Skeletons';
import { useCart } from '../hooks/useCart';
import { formatPrice } from '../utils/formatters';

function CartPage() {
  const navigate = useNavigate();
  const {
    items,
    totalItems,
    subtotal,
    total,
    isLoading,
    error,
    updateQuantity,
    removeItem,
    clearCart,
    refreshCart,
  } = useCart();

  const [actionError, setActionError] = useState('');
  const [busyItemId, setBusyItemId] = useState(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const unavailableItems = items.filter((item) => !item.is_available);
  const hasUnavailableItems = unavailableItems.length > 0;
  const availableItemsCount = items.filter((item) => item.is_available).length;

  async function handleQuantityChange(item, nextQuantity) {
    if (nextQuantity < 1) return;
    setActionError('');
    setBusyItemId(item.id);
    try {
      await updateQuantity(item.id, nextQuantity);
    } catch (err) {
      setActionError(err?.message || 'Unable to update quantity.');
    } finally {
      setBusyItemId(null);
    }
  }

  async function handleRemoveItem(itemId) {
    setActionError('');
    setBusyItemId(itemId);
    try {
      await removeItem(itemId);
    } catch (err) {
      setActionError(err?.message || 'Unable to remove item.');
    } finally {
      setBusyItemId(null);
    }
  }

  async function handleConfirmClearCart() {
    setActionError('');
    setBusyItemId('clear');
    try {
      await clearCart();
      setConfirmClear(false);
    } catch (err) {
      setActionError(err?.message || 'Unable to clear cart.');
    } finally {
      setBusyItemId(null);
    }
  }

  const displayedError = actionError || error;

  return (
    <div>
      <PageHeader
        eyebrow="Your Bag"
        title="Shopping Cart"
        subtitle="Review items in your cart, adjust quantities, and verify stock availability."
        badge={`${totalItems} ${totalItems === 1 ? 'item' : 'items'}`}
      />

      {displayedError && (
        <div
          className="alert alert-danger d-flex flex-column flex-sm-row justify-content-between align-items-sm-center gap-2"
          role="alert"
        >
          <span>{displayedError}</span>
          <button
            type="button"
            className="btn btn-outline-danger btn-sm"
            onClick={() => {
              setActionError('');
              refreshCart().catch(() => {});
            }}
          >
            Refresh Cart
          </button>
        </div>
      )}

      {isLoading && items.length === 0 ? (
        <div className="nxc-card p-4" role="status" aria-live="polite">
          <span className="visually-hidden">Loading your shopping cart...</span>
          <div className="row g-4">
            <div className="col-12 col-lg-8 d-flex flex-column gap-3">
              {[0, 1].map((idx) => (
                <div key={idx} className="d-flex gap-3 align-items-center p-3 border rounded-3">
                  <SkeletonBlock width="88px" height="88px" rounded />
                  <div className="flex-grow-1">
                    <SkeletonText lines={3} />
                  </div>
                </div>
              ))}
            </div>
            <div className="col-12 col-lg-4">
              <SkeletonBlock width="100%" height="220px" rounded />
            </div>
          </div>
        </div>
      ) : items.length === 0 ? (
        <div className="nxc-card p-5 text-center">
          <div className="d-inline-flex align-items-center justify-content-center rounded-circle p-3 mb-3 bg-light text-primary">
            <CartIcon size={32} />
          </div>
          <h2 className="h4 nxc-heading mb-2">Your Cart Is Empty</h2>
          <p className="text-muted mb-4" style={{ maxWidth: '42ch', marginInline: 'auto' }}>
            Explore the NexaCart catalog to discover laptops, accessories, and electronics.
          </p>
          <Link to="/products" className="nxc-btn nxc-btn-primary px-4">
            Continue Shopping
          </Link>
        </div>
      ) : (
        <div className="row g-4 align-items-start">
          {/* Cart Items Column */}
          <div className="col-12 col-lg-8">
            {hasUnavailableItems && (
              <div
                className="alert alert-warning d-flex align-items-start gap-2 mb-3"
                role="status"
              >
                <WarningIcon size={18} className="mt-1 flex-shrink-0" />
                <div>
                  <strong>Action needed:</strong> One or more items in your cart are
                  currently unavailable or exceed stock limits. They remain listed below but
                  are excluded from your payable subtotal until removed or adjusted.
                </div>
              </div>
            )}

            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
              <span className="text-muted small">
                Showing <strong className="text-dark nxc-tabular-nums">{items.length}</strong>{' '}
                {items.length === 1 ? 'product' : 'products'} (
                <span className="nxc-tabular-nums">{totalItems}</span> total{' '}
                {totalItems === 1 ? 'unit' : 'units'})
              </span>

              {!confirmClear && (
                <button
                  type="button"
                  className="btn btn-outline-danger btn-sm d-inline-flex align-items-center gap-1"
                  onClick={() => setConfirmClear(true)}
                  disabled={isLoading || busyItemId === 'clear'}
                >
                  <TrashIcon size={14} />
                  <span>Clear Cart</span>
                </button>
              )}
            </div>

            {confirmClear && (
              <div
                className="nxc-card p-3 border-danger mb-3"
                role="alertdialog"
                aria-labelledby="confirm-clear-cart-title"
              >
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                  <div>
                    <div id="confirm-clear-cart-title" className="fw-semibold text-danger small">
                      Clear all items from your shopping cart?
                    </div>
                    <div className="nxc-caption">
                      This will remove every product currently in your bag.
                    </div>
                  </div>
                  <div className="d-flex gap-2">
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={handleConfirmClearCart}
                      disabled={busyItemId === 'clear'}
                    >
                      {busyItemId === 'clear' ? 'Clearing...' : 'Confirm Clear Cart'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline-secondary btn-sm"
                      onClick={() => setConfirmClear(false)}
                      disabled={busyItemId === 'clear'}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="d-flex flex-column gap-3">
              {items.map((item) => {
                const product = item.product;
                const stockQty = Number(product.stock_quantity ?? 0);
                const isBusy = busyItemId === item.id;
                const canAdjustQuantity =
                  product.is_active !== false && stockQty > 0;
                const canDecrease = canAdjustQuantity && item.quantity > 1;
                const canIncrease = canAdjustQuantity && item.quantity < stockQty;

                return (
                  <div
                    key={item.id}
                    className={`nxc-card p-3 ${
                      item.is_available ? '' : 'nxc-unavailable-card'
                    }`}
                  >
                    <div className="d-flex flex-column flex-sm-row gap-3 align-items-sm-center">
                      <Link
                        to={`/products/${product.id}`}
                        className="flex-shrink-0 align-self-start align-self-sm-center"
                      >
                        <ProductImage
                          src={product.image}
                          alt={product.name}
                          fallbackLabel={product.brand || 'Product'}
                          size="thumb-md"
                          className="rounded-3 border"
                        />
                      </Link>

                      <div className="flex-grow-1 min-w-0">
                        <div className="d-flex flex-wrap align-items-center gap-2 mb-1">
                          {product.brand && (
                            <span className="nxc-label">{product.brand}</span>
                          )}
                          {product.category?.name && (
                            <span className="nxc-badge nxc-badge-neutral">
                              {product.category.name}
                            </span>
                          )}
                          {!item.is_available && (
                            <span className="nxc-badge nxc-badge-warning">
                              Unavailable
                            </span>
                          )}
                        </div>

                        <h2 className="h6 nxc-heading mb-1">
                          <Link
                            to={`/products/${product.id}`}
                            className="text-decoration-none text-dark"
                          >
                            {product.name}
                          </Link>
                        </h2>

                        <div className="small text-muted">
                          Unit Price:{' '}
                          <span className="fw-semibold text-dark nxc-tabular-nums">
                            {formatPrice(item.unit_price)}
                          </span>
                        </div>

                        {item.availability_message && (
                          <div className="text-danger small fw-medium mt-2">
                            {item.availability_message}
                          </div>
                        )}
                      </div>

                      <div className="d-flex flex-row flex-sm-column justify-content-between align-items-center align-items-sm-end gap-2 pt-2 pt-sm-0 border-top border-sm-0">
                        <div className="nxc-qty-stepper">
                          <button
                            type="button"
                            className="nxc-qty-btn"
                            onClick={() =>
                              handleQuantityChange(
                                item,
                                Math.min(item.quantity - 1, stockQty)
                              )
                            }
                            disabled={isBusy || isLoading || !canDecrease}
                            aria-label={`Decrease quantity for ${product.name}`}
                          >
                            -
                          </button>
                          <span
                            className="nxc-qty-input d-inline-flex align-items-center justify-content-center nxc-tabular-nums"
                            aria-label={`Quantity for ${product.name}`}
                          >
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            className="nxc-qty-btn"
                            onClick={() =>
                              handleQuantityChange(item, item.quantity + 1)
                            }
                            disabled={isBusy || isLoading || !canIncrease}
                            aria-label={`Increase quantity for ${product.name}`}
                          >
                            +
                          </button>
                        </div>

                        <div className="text-end">
                          <div className="fw-bold text-dark fs-6 nxc-tabular-nums">
                            {formatPrice(item.line_total)}
                          </div>
                          {!item.is_available && (
                            <div className="nxc-caption">
                              Excluded from payable total
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          className="btn btn-link btn-sm text-danger text-decoration-none p-0 d-inline-flex align-items-center gap-1"
                          onClick={() => handleRemoveItem(item.id)}
                          disabled={isBusy || isLoading}
                        >
                          <TrashIcon size={13} />
                          <span>{isBusy ? 'Updating...' : 'Remove'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Sticky Order Summary Column */}
          <div className="col-12 col-lg-4">
            <div className="nxc-card p-4 nxc-sticky-summary">
              <h2 className="h5 nxc-heading mb-3">Order Summary</h2>

              <div className="d-flex justify-content-between small text-muted mb-2">
                <span>Total Quantity in Cart</span>
                <span className="fw-medium text-dark nxc-tabular-nums">{totalItems}</span>
              </div>

              <div className="d-flex justify-content-between small mb-2">
                <span className="text-muted">Payable Subtotal</span>
                <span className="fw-semibold text-dark nxc-tabular-nums">
                  {formatPrice(subtotal)}
                </span>
              </div>

              <div className="d-flex justify-content-between border-top pt-3 mt-2 mb-3">
                <span className="fw-bold fs-5 text-dark">Total</span>
                <span className="fw-bold fs-5 text-dark nxc-tabular-nums">
                  {formatPrice(total)}
                </span>
              </div>

              <div className="p-2 px-3 rounded-3 bg-light border small text-muted mb-3 d-flex align-items-center gap-2">
                <CheckIcon size={15} className="text-success" />
                <span>Cash on Delivery available at checkout</span>
              </div>

              {hasUnavailableItems && (
                <div className="alert alert-warning small py-2 px-3 mb-3">
                  Remove or adjust unavailable items before proceeding to checkout.
                </div>
              )}

              <div className="d-grid gap-2">
                <button
                  type="button"
                  className="nxc-btn nxc-btn-primary py-2"
                  disabled={hasUnavailableItems || availableItemsCount === 0 || isLoading}
                  onClick={() => navigate('/checkout')}
                >
                  <span>Proceed to Checkout</span>
                  <ChevronIcon direction="right" size={16} />
                </button>
                <Link to="/products" className="nxc-btn nxc-btn-secondary py-2">
                  Continue Shopping
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default CartPage;
