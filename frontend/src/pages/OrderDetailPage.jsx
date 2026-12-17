import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  CheckIcon,
  ChevronIcon,
  PackageIcon,
  WarningIcon,
} from '../components/common/Icons';
import OrderStatusBadge from '../components/common/OrderStatusBadge';
import PageHeader from '../components/common/PageHeader';
import ProductImage from '../components/common/ProductImage';
import { SkeletonBlock, SkeletonText } from '../components/common/Skeletons';
import { cancelOrder, getOrderById } from '../services/orderService';
import { formatPrice } from '../utils/formatters';

const CANCELLABLE_STATUSES = new Set(['PENDING', 'CONFIRMED']);

const ORDER_PROGRESS_STEPS = [
  { key: 'PENDING', label: 'Pending' },
  { key: 'CONFIRMED', label: 'Confirmed' },
  { key: 'PROCESSING', label: 'Processing' },
  { key: 'SHIPPED', label: 'Shipped' },
  { key: 'DELIVERED', label: 'Delivered' },
];

function OrderDetailPage() {
  const { id } = useParams();

  const [order, setOrder] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [isConfirmingCancel, setIsConfirmingCancel] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const [cancelSuccess, setCancelSuccess] = useState('');

  const loadOrder = useCallback(async () => {
    if (!id || !/^\d+$/.test(String(id))) {
      setErrorMessage('Invalid order identifier.');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setErrorMessage('');
    try {
      const data = await getOrderById(id);
      setOrder(data);
    } catch (err) {
      setErrorMessage(
        err?.status === 404
          ? 'Order not found.'
          : err?.message || 'Unable to load order details.'
      );
      setOrder(null);
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  async function handleConfirmCancelOrder() {
    if (!order || isCancelling) return;
    setIsCancelling(true);
    setCancelError('');
    setCancelSuccess('');
    try {
      const updated = await cancelOrder(order.id);
      setOrder(updated);
      setIsConfirmingCancel(false);
      setCancelSuccess('Order cancelled successfully.');
    } catch (err) {
      setCancelError(err?.message || 'Unable to cancel this order.');
    } finally {
      setIsCancelling(false);
    }
  }

  if (isLoading) {
    return (
      <div className="nxc-card p-4" role="status" aria-live="polite">
        <span className="visually-hidden">Loading order details...</span>
        <SkeletonBlock width="100%" height="96px" rounded className="mb-4" />
        <SkeletonText lines={5} />
      </div>
    );
  }

  if (errorMessage || !order) {
    return (
      <div className="nxc-card p-5 text-center">
        <div className="d-inline-flex align-items-center justify-content-center rounded-circle p-3 mb-3 bg-light text-muted">
          <PackageIcon size={32} />
        </div>
        <h1 className="h4 nxc-heading mb-2">Order Unavailable</h1>
        <p className="text-muted mb-4">{errorMessage || 'Order could not be loaded.'}</p>
        <Link to="/orders" className="nxc-btn nxc-btn-primary">
          Back to My Orders
        </Link>
      </div>
    );
  }

  const addr = order.shipping_address || {};
  const canCancel = CANCELLABLE_STATUSES.has(order.status);
  const isCancelled = order.status === 'CANCELLED';
  const activeStepIndex = ORDER_PROGRESS_STEPS.findIndex(
    (step) => step.key === order.status
  );

  return (
    <div>
      <PageHeader
        eyebrow="Order Receipt"
        title={`Order ${order.order_number}`}
        subtitle={`Placed on ${
          order.created_at
            ? new Date(order.created_at).toLocaleString('en-IN')
            : '-'
        }`}
        actions={<OrderStatusBadge status={order.status} />}
      />

      {cancelSuccess && (
        <div className="alert alert-success mb-4" role="status">
          {cancelSuccess}
        </div>
      )}

      {cancelError && (
        <div className="alert alert-danger mb-4" role="alert">
          {cancelError}
        </div>
      )}

      {/* Visual Fulfillment Progress Timeline */}
      <section className="nxc-card p-4 mb-4" aria-label="Order fulfillment progress">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <h2 className="h6 nxc-heading mb-0">Order Progress</h2>
          <OrderStatusBadge status={order.status} />
        </div>

        {isCancelled ? (
          <div className="alert alert-danger d-flex align-items-center gap-2 mb-0" role="status">
            <WarningIcon size={18} />
            <span>
              This order was cancelled. Cancelled orders are in a final terminal state.
            </span>
          </div>
        ) : (
          <ol className="list-unstyled nxc-order-timeline mb-0">
            {ORDER_PROGRESS_STEPS.map((step, index) => {
              const isDone = activeStepIndex > index || order.status === 'DELIVERED';
              const isCurrent = activeStepIndex === index && order.status !== 'DELIVERED';
              const stepClass = isDone
                ? 'is-done'
                : isCurrent
                  ? 'is-current'
                  : '';

              return (
                <li
                  key={step.key}
                  className={`nxc-timeline-step ${stepClass}`}
                  aria-current={isCurrent ? 'step' : undefined}
                >
                  <span className="nxc-timeline-dot" aria-hidden="true">
                    {isDone ? <CheckIcon size={12} strokeWidth={2.5} /> : index + 1}
                  </span>
                  <span>{step.label}</span>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <div className="row g-4 align-items-start">
        <div className="col-12 col-lg-8 d-flex flex-column gap-4">
          {/* Historical Items */}
          <div className="nxc-card p-4">
            <h2 className="h5 nxc-heading mb-3">Ordered Items</h2>
            <div className="d-flex flex-column gap-3">
              {(order.items || []).map((item) => (
                <div
                  key={item.id}
                  className="border rounded-3 p-3 d-flex flex-wrap justify-content-between align-items-center gap-3"
                >
                  <div className="d-flex align-items-center gap-3 min-w-0">
                    <ProductImage
                      src={item.product_image}
                      alt={item.product_name}
                      fallbackLabel={item.product_brand || 'Item'}
                      size="thumb-md"
                      className="rounded-3 border"
                    />
                    <div className="min-w-0">
                      <div className="fw-semibold text-dark">{item.product_name}</div>
                      {item.product_brand && (
                        <div className="nxc-caption">{item.product_brand}</div>
                      )}
                      <div className="small text-muted mt-1 nxc-tabular-nums">
                        Unit Price: {formatPrice(item.unit_price)} &middot; Qty:{' '}
                        {item.quantity}
                      </div>
                    </div>
                  </div>

                  <div className="fw-bold text-dark fs-6 text-nowrap nxc-tabular-nums">
                    {formatPrice(item.line_total)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Immutable Shipping Address */}
          <div className="nxc-card p-4">
            <h2 className="h5 nxc-heading mb-3">Delivery Address Snapshot</h2>
            <div className="small">
              <div className="fw-semibold text-dark">{addr.full_name}</div>
              <div>
                {addr.address_line_1}
                {addr.address_line_2 ? `, ${addr.address_line_2}` : ''}
              </div>
              <div>
                {addr.city}, {addr.state} {addr.postal_code}, {addr.country}
              </div>
              <div className="text-muted mt-1">
                Phone: <span className="nxc-tabular-nums">{addr.phone_number}</span>
              </div>
              {order.notes && (
                <div className="text-muted mt-2 pt-2 border-top">
                  <strong>Order Notes:</strong> {order.notes}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Payment & Totals */}
        <div className="col-12 col-lg-4">
          <div className="nxc-card p-4 nxc-sticky-summary">
            <h2 className="h5 nxc-heading mb-3">Order Receipt</h2>

            <div className="d-flex justify-content-between align-items-center small mb-2">
              <span className="text-muted">Order Status</span>
              <OrderStatusBadge status={order.status} />
            </div>
            <div className="d-flex justify-content-between align-items-center small mb-2">
              <span className="text-muted">Payment Status</span>
              <OrderStatusBadge status={order.payment_status} type="payment" />
            </div>
            <div className="d-flex justify-content-between small mb-3">
              <span className="text-muted">Payment Method</span>
              <span className="fw-medium">{order.payment_method}</span>
            </div>

            <div className="border-top pt-3 d-flex flex-column gap-2 small">
              <div className="d-flex justify-content-between text-muted">
                <span>Subtotal</span>
                <span className="nxc-tabular-nums">{formatPrice(order.subtotal)}</span>
              </div>
              <div className="d-flex justify-content-between text-muted">
                <span>Shipping</span>
                <span className="nxc-tabular-nums">{formatPrice(order.shipping_cost)}</span>
              </div>
              <div className="d-flex justify-content-between text-muted">
                <span>Tax</span>
                <span className="nxc-tabular-nums">{formatPrice(order.tax_amount)}</span>
              </div>
              <div className="d-flex justify-content-between text-muted">
                <span>Discount</span>
                <span className="nxc-tabular-nums">{formatPrice(order.discount_amount)}</span>
              </div>
            </div>

            <div className="d-flex justify-content-between border-top pt-3 mt-3 mb-4">
              <span className="fw-bold fs-5 text-dark">Total</span>
              <span className="fw-bold fs-5 text-dark nxc-tabular-nums">
                {formatPrice(order.total_amount)}
              </span>
            </div>

            {canCancel && isConfirmingCancel && (
              <div
                className="p-3 rounded-3 border border-danger bg-danger-subtle mb-3"
                role="alertdialog"
                aria-labelledby="cancel-order-confirm-title"
              >
                <div id="cancel-order-confirm-title" className="small fw-semibold text-danger mb-2">
                  Are you sure you want to cancel this order? Reserved stock will be
                  released.
                </div>
                <div className="d-flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={handleConfirmCancelOrder}
                    disabled={isCancelling}
                  >
                    {isCancelling ? 'Cancelling Order...' : 'Confirm Cancellation'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline-secondary btn-sm"
                    onClick={() => setIsConfirmingCancel(false)}
                    disabled={isCancelling}
                  >
                    Keep Order
                  </button>
                </div>
              </div>
            )}

            <div className="d-grid gap-2">
              {canCancel && !isConfirmingCancel && (
                <button
                  type="button"
                  className="nxc-btn nxc-btn-danger py-2"
                  onClick={() => setIsConfirmingCancel(true)}
                  disabled={isCancelling}
                >
                  Cancel Order
                </button>
              )}
              <Link to="/orders" className="nxc-btn nxc-btn-secondary py-2">
                <ChevronIcon direction="left" size={15} />
                <span>Back to My Orders</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default OrderDetailPage;
