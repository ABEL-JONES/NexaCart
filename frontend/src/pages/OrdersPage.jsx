import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronIcon, PackageIcon } from '../components/common/Icons';
import OrderStatusBadge from '../components/common/OrderStatusBadge';
import PageHeader from '../components/common/PageHeader';
import { SkeletonBlock, SkeletonText } from '../components/common/Skeletons';
import { getOrders } from '../services/orderService';
import { formatPrice } from '../utils/formatters';

function OrdersPage() {
  const [orders, setOrders] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  const loadOrders = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage('');
    try {
      const data = await getOrders();
      setOrders(data);
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to load your orders.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  return (
    <div>
      <PageHeader
        eyebrow="Account History"
        title="My Orders"
        subtitle="Track order progress, inspect historical receipts, and manage eligible cancellations."
        actions={
          !isLoading && !errorMessage ? (
            <span className="nxc-badge nxc-badge-neutral nxc-tabular-nums">
              {orders.length} {orders.length === 1 ? 'Order' : 'Orders'}
            </span>
          ) : null
        }
      />

      {isLoading ? (
        <div className="d-flex flex-column gap-3" role="status" aria-live="polite">
          <span className="visually-hidden">Loading your orders...</span>
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="nxc-card p-4">
              <SkeletonText lines={2} />
            </div>
          ))}
        </div>
      ) : errorMessage ? (
        <div
          className="alert alert-danger d-flex flex-wrap justify-content-between align-items-center gap-2"
          role="alert"
        >
          <span>{errorMessage}</span>
          <button
            type="button"
            className="btn btn-outline-danger btn-sm"
            onClick={loadOrders}
          >
            Retry
          </button>
        </div>
      ) : orders.length === 0 ? (
        <div className="nxc-card p-5 text-center">
          <div className="d-inline-flex align-items-center justify-content-center rounded-circle p-3 mb-3 bg-light text-muted">
            <PackageIcon size={32} />
          </div>
          <h2 className="h4 nxc-heading mb-2">No Orders Yet</h2>
          <p className="text-muted mb-4" style={{ maxWidth: '40ch', marginInline: 'auto' }}>
            You haven&apos;t placed any orders yet. Explore our catalog to get started.
          </p>
          <Link to="/products" className="nxc-btn nxc-btn-primary px-4">
            Browse Products
          </Link>
        </div>
      ) : (
        <div className="d-flex flex-column gap-3">
          {orders.map((order) => (
            <article key={order.id} className="nxc-card nxc-card-interactive p-3 p-md-4">
              <div className="row g-3 align-items-center">
                <div className="col-12 col-md-4">
                  <div className="nxc-caption mb-1">Order Number</div>
                  <div className="fw-bold text-dark nxc-mono nxc-tabular-nums">
                    {order.order_number}
                  </div>
                  <div className="small text-muted mt-1">
                    Placed on{' '}
                    {order.created_at
                      ? new Date(order.created_at).toLocaleDateString('en-IN', {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                        })
                      : '-'}
                  </div>
                </div>

                <div className="col-6 col-md-3">
                  <div className="nxc-caption mb-1">Status &amp; Payment</div>
                  <div className="d-flex flex-wrap gap-1">
                    <OrderStatusBadge status={order.status} />
                    <OrderStatusBadge status={order.payment_status} type="payment" />
                  </div>
                </div>

                <div className="col-6 col-md-3">
                  <div className="nxc-caption nxc-tabular-nums mb-1">
                    {order.total_items}{' '}
                    {order.total_items === 1 ? 'item' : 'items'}
                  </div>
                  <div className="fw-bold fs-5 text-dark nxc-tabular-nums">
                    {formatPrice(order.total_amount)}
                  </div>
                </div>

                <div className="col-12 col-md-2 text-md-end">
                  <Link
                    to={`/orders/${order.id}`}
                    className="nxc-btn nxc-btn-secondary btn-sm w-100 w-md-auto"
                    style={{ minHeight: '2.25rem' }}
                  >
                    <span>View Details</span>
                    <ChevronIcon direction="right" size={14} />
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export default OrdersPage;
