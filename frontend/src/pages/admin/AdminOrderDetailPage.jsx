import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronIcon, PackageIcon } from '../../components/common/Icons';
import OrderStatusBadge from '../../components/common/OrderStatusBadge';
import PageHeader from '../../components/common/PageHeader';
import ProductImage from '../../components/common/ProductImage';
import { SkeletonBlock, SkeletonText } from '../../components/common/Skeletons';
import {
  getAdminOrderById,
  getAdminOrderSummary,
  updateAdminOrderStatus,
} from '../../services/orderService';
import { formatPrice } from '../../utils/formatters';

function AdminOrderDetailPage() {
  const { id } = useParams();

  const [order, setOrder] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  const [selectedStatus, setSelectedStatus] = useState('');
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [statusSuccess, setStatusSuccess] = useState('');
  const [statusError, setStatusError] = useState('');

  const loadOrder = useCallback(async () => {
    if (!id || !/^\d+$/.test(String(id))) {
      setErrorMessage('Invalid order identifier.');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setErrorMessage('');
    setSelectedStatus('');
    setConfirmingCancel(false);
    try {
      const data = await getAdminOrderById(id);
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

  async function submitStatusChange(nextStatus) {
    if (!order || !nextStatus || isUpdatingStatus) return;

    setIsUpdatingStatus(true);
    setStatusError('');
    setStatusSuccess('');

    try {
      const updatedOrder = await updateAdminOrderStatus(order.id, nextStatus);
      setOrder(updatedOrder);
      setSelectedStatus('');
      setConfirmingCancel(false);
      setStatusSuccess(`Order status updated to ${updatedOrder.status}.`);
      // Refresh dashboard summary statistics so aggregate metrics stay synchronized.
      getAdminOrderSummary().catch(() => {});
    } catch (err) {
      setStatusError(err?.message || 'Unable to update order status.');
    } finally {
      setIsUpdatingStatus(false);
    }
  }

  function handleStatusSubmit(event) {
    event.preventDefault();
    const nextAllowed = Array.isArray(order?.allowed_transitions)
      ? order.allowed_transitions.filter((statusCode) => statusCode !== 'CANCELLED')
      : [];
    const targetStatus = nextAllowed.includes(selectedStatus)
      ? selectedStatus
      : nextAllowed[0] || '';
    submitStatusChange(targetStatus);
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
          <PackageIcon size={28} />
        </div>
        <h1 className="h4 nxc-heading mb-2">Order Unavailable</h1>
        <p className="text-muted mb-4">{errorMessage || 'Order could not be loaded.'}</p>
        <div className="d-flex justify-content-center gap-2">
          <button
            type="button"
            className="btn btn-outline-primary"
            onClick={loadOrder}
          >
            Retry
          </button>
          <Link to="/admin/orders" className="nxc-btn nxc-btn-primary">
            Back to Admin Orders
          </Link>
        </div>
      </div>
    );
  }

  const addr = order.shipping_address || {};
  const allowedTransitions = Array.isArray(order.allowed_transitions)
    ? order.allowed_transitions
    : [];
  const fulfillmentTransitions = allowedTransitions.filter(
    (statusCode) => statusCode !== 'CANCELLED'
  );
  const activeSelectedStatus = fulfillmentTransitions.includes(selectedStatus)
    ? selectedStatus
    : fulfillmentTransitions[0] || '';
  const canCancel = allowedTransitions.includes('CANCELLED');

  return (
    <div>
      <PageHeader
        eyebrow="Fulfillment Detail"
        title={`Order ${order.order_number}`}
        subtitle={`Placed on ${
          order.created_at
            ? new Date(order.created_at).toLocaleString('en-IN')
            : '-'
        }`}
        breadcrumbs={[
          { label: 'Admin Portal', to: '/admin' },
          { label: 'Orders', to: '/admin/orders' },
          { label: order.order_number },
        ]}
        actions={
          <>
            <OrderStatusBadge status={order.status} />
            <Link
              to="/admin/orders"
              className="nxc-btn nxc-btn-secondary btn-sm py-1 px-2"
              style={{ minHeight: '2rem' }}
            >
              <ChevronIcon direction="left" size={14} />
              <span>Back to Orders</span>
            </Link>
          </>
        }
      />

      {statusSuccess && (
        <div className="alert alert-success mb-4" role="status">
          {statusSuccess}
        </div>
      )}

      {statusError && (
        <div className="alert alert-danger mb-4" role="alert">
          {statusError}
        </div>
      )}

      <div className="row g-4 align-items-start">
        {/* Left Column: Items, Customer & Shipping Address */}
        <div className="col-12 col-lg-8 d-flex flex-column gap-4">
          <div className="nxc-card p-4">
            <h2 className="h5 nxc-heading mb-3 nxc-tabular-nums">
              Ordered Items ({order.total_items ?? (order.items || []).length})
            </h2>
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

          <div className="row g-4">
            <div className="col-12 col-md-6">
              <div className="nxc-card p-4 h-100">
                <h2 className="h5 nxc-heading mb-3">Customer Information</h2>
                <div className="small d-flex flex-column gap-2">
                  <div>
                    <span className="text-muted">Username: </span>
                    <span className="fw-semibold">{order.customer_username}</span>
                  </div>
                  <div>
                    <span className="text-muted">Email: </span>
                    <span className="fw-semibold">
                      {order.customer_email || 'Not provided'}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted">Last Updated: </span>
                    <span>
                      {order.updated_at
                        ? new Date(order.updated_at).toLocaleString('en-IN')
                        : '-'}
                    </span>
                  </div>
                  {order.notes && (
                    <div className="border-top pt-2 mt-1">
                      <div className="text-muted fw-semibold mb-1">Customer Notes</div>
                      <div>{order.notes}</div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="col-12 col-md-6">
              <div className="nxc-card p-4 h-100">
                <h2 className="h5 nxc-heading mb-3">Shipping Address Snapshot</h2>
                <div className="small">
                  <div className="fw-semibold text-dark">{addr.full_name}</div>
                  <div>
                    {addr.address_line_1}
                    {addr.address_line_2 ? `, ${addr.address_line_2}` : ''}
                  </div>
                  <div>
                    {addr.city}, {addr.state} {addr.postal_code}, {addr.country}
                  </div>
                  <div className="text-muted mt-2">
                    Phone: <span className="nxc-tabular-nums">{addr.phone_number}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Payment, Totals & Status Management */}
        <div className="col-12 col-lg-4 d-flex flex-column gap-4 nxc-sticky-summary">
          <div className="nxc-card p-4">
            <h2 className="h5 nxc-heading mb-3">Payment &amp; Totals</h2>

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
              <span className="fw-semibold">{order.payment_method}</span>
            </div>

            <div className="border-top pt-3 d-flex flex-column gap-2 small">
              <div className="d-flex justify-content-between text-muted">
                <span>Subtotal</span>
                <span className="nxc-tabular-nums">{formatPrice(order.subtotal)}</span>
              </div>
              <div className="d-flex justify-content-between text-muted">
                <span>Shipping Cost</span>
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

            <div className="d-flex justify-content-between border-top pt-3 mt-3">
              <span className="fw-bold fs-5 text-dark">Total</span>
              <span className="fw-bold fs-5 text-dark nxc-tabular-nums">
                {formatPrice(order.total_amount)}
              </span>
            </div>
          </div>

          <div className="nxc-card p-4">
            <h2 className="h5 nxc-heading mb-3">Order Status Management</h2>

            {allowedTransitions.length === 0 ? (
              <p className="small text-muted mb-0">
                This order is in a terminal state (<strong>{order.status}</strong>) and
                cannot transition further.
              </p>
            ) : (
              <div className="d-flex flex-column gap-3">
                {fulfillmentTransitions.length > 0 && (
                  <form onSubmit={handleStatusSubmit} className="d-flex flex-column gap-2">
                    <label
                      htmlFor="admin-next-status"
                      className="form-label fw-semibold small mb-0"
                    >
                      Advance Fulfillment Status
                    </label>
                    <select
                      id="admin-next-status"
                      className="form-select nxc-input"
                      value={activeSelectedStatus}
                      onChange={(event) => setSelectedStatus(event.target.value)}
                      disabled={isUpdatingStatus}
                    >
                      {fulfillmentTransitions.map((statusOption) => (
                        <option key={statusOption} value={statusOption}>
                          {statusOption}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      className="nxc-btn nxc-btn-primary"
                      disabled={isUpdatingStatus || !activeSelectedStatus}
                    >
                      {isUpdatingStatus ? 'Updating Status...' : 'Update Status'}
                    </button>
                  </form>
                )}

                {canCancel && (
                  <div className="border-top pt-3">
                    {!confirmingCancel ? (
                      <button
                        type="button"
                        className="nxc-btn nxc-btn-danger w-100"
                        onClick={() => setConfirmingCancel(true)}
                        disabled={isUpdatingStatus}
                      >
                        Cancel Order
                      </button>
                    ) : (
                      <div className="border border-danger-subtle rounded-3 p-3 bg-light">
                        <p className="small text-danger fw-semibold mb-2">
                          Cancel this order? Ordered quantities will be restored to
                          inventory.
                        </p>
                        <div className="d-flex gap-2">
                          <button
                            type="button"
                            className="btn btn-danger btn-sm flex-grow-1"
                            onClick={() => submitStatusChange('CANCELLED')}
                            disabled={isUpdatingStatus}
                          >
                            {isUpdatingStatus
                              ? 'Cancelling...'
                              : 'Confirm Cancel Order'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline-secondary btn-sm"
                            onClick={() => setConfirmingCancel(false)}
                            disabled={isUpdatingStatus}
                          >
                            Keep Order
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default AdminOrderDetailPage;
