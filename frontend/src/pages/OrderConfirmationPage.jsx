import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  CheckIcon,
  ChevronIcon,
  PackageIcon,
} from '../components/common/Icons';
import OrderStatusBadge from '../components/common/OrderStatusBadge';
import PageHeader from '../components/common/PageHeader';
import ProductImage from '../components/common/ProductImage';
import { SkeletonBlock, SkeletonText } from '../components/common/Skeletons';
import { getOrderById } from '../services/orderService';
import { formatPrice } from '../utils/formatters';

function OrderConfirmationPage() {
  const { id } = useParams();
  const location = useLocation();
  const initialOrder = location.state?.order || null;

  const [order, setOrder] = useState(initialOrder);
  const [isLoading, setIsLoading] = useState(!initialOrder);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (initialOrder && String(initialOrder.id) === String(id)) {
      setOrder(initialOrder);
      setIsLoading(false);
      return;
    }

    let isMounted = true;
    setIsLoading(true);
    setErrorMessage('');
    getOrderById(id)
      .then((data) => {
        if (isMounted) setOrder(data);
      })
      .catch((err) => {
        if (isMounted) {
          setErrorMessage(err?.message || 'Unable to load order confirmation.');
        }
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [id, initialOrder]);

  if (isLoading) {
    return (
      <div className="nxc-card p-4 p-md-5" role="status" aria-live="polite">
        <span className="visually-hidden">Loading order confirmation...</span>
        <SkeletonBlock width="100%" height="120px" rounded className="mb-4" />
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
        <h1 className="h4 nxc-heading mb-2">Order Not Found</h1>
        <p className="text-muted mb-4">{errorMessage || 'Order could not be loaded.'}</p>
        <Link to="/orders" className="nxc-btn nxc-btn-primary">
          Go to My Orders
        </Link>
      </div>
    );
  }

  const addr = order.shipping_address || {};

  return (
    <div>
      {/* Completed 3-Step Checkout Stepper */}
      <ol
        className="list-unstyled nxc-checkout-steps mb-4"
        aria-label="Checkout progress"
      >
        <li>
          <div className="nxc-step-item is-done">
            <span className="nxc-step-num" aria-hidden="true">
              <CheckIcon size={13} />
            </span>
            <span>1. Cart</span>
          </div>
        </li>
        <li>
          <div className="nxc-step-item is-done">
            <span className="nxc-step-num" aria-hidden="true">
              <CheckIcon size={13} />
            </span>
            <span>2. Delivery &amp; Payment</span>
          </div>
        </li>
        <li aria-current="step">
          <div className="nxc-step-item is-done">
            <span className="nxc-step-num" aria-hidden="true">
              <CheckIcon size={13} />
            </span>
            <span>3. Confirmation</span>
          </div>
        </li>
      </ol>

      {/* Success Banner */}
      <div
        className="nxc-card p-4 p-md-5 text-center mb-4"
        role="status"
        style={{
          background: 'linear-gradient(135deg, #ECFDF5 0%, #FFFFFF 60%, #EEF2FF 100%)',
        }}
      >
        <div
          className="d-inline-flex align-items-center justify-content-center rounded-circle mb-3 text-white"
          style={{ width: '3.5rem', height: '3.5rem', backgroundColor: 'var(--nxc-success)' }}
          aria-hidden="true"
        >
          <CheckIcon size={28} strokeWidth={2.5} />
        </div>
        <PageHeader
          title="Order Confirmed"
          subtitle="Thank you for your purchase. Your order has been received and is queued for processing."
          className="mb-3"
        />
        <div className="d-inline-flex flex-wrap align-items-center justify-content-center gap-2 px-3 py-2 rounded-3 bg-white border">
          <span className="small text-muted">Order Number:</span>
          <span className="fw-bold nxc-mono text-dark nxc-tabular-nums">
            {order.order_number}
          </span>
        </div>
        <p className="small text-muted mt-2 mb-0">
          Order <strong>{order.order_number}</strong> has been placed successfully.
        </p>
      </div>

      <div className="row g-4 align-items-start">
        <div className="col-12 col-lg-8 d-flex flex-column gap-4">
          <div className="nxc-card p-4">
            <h2 className="h5 nxc-heading mb-3">Ordered Items</h2>
            <div className="d-flex flex-column gap-3">
              {(order.items || []).map((item) => (
                <div
                  key={item.id}
                  className="border rounded-3 p-3 d-flex justify-content-between align-items-center gap-3"
                >
                  <div className="d-flex align-items-center gap-3 min-w-0">
                    <ProductImage
                      src={item.product_image}
                      alt={item.product_name}
                      fallbackLabel={item.product_brand || 'Item'}
                      size="thumb-sm"
                      className="rounded border"
                    />
                    <div className="min-w-0">
                      <div className="fw-semibold text-dark">{item.product_name}</div>
                      {item.product_brand && (
                        <div className="nxc-caption">{item.product_brand}</div>
                      )}
                      <div className="small text-muted nxc-tabular-nums">
                        {formatPrice(item.unit_price)} &times; {item.quantity}
                      </div>
                    </div>
                  </div>
                  <div className="fw-bold text-dark text-nowrap nxc-tabular-nums">
                    {formatPrice(item.line_total)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="nxc-card p-4">
            <h2 className="h5 nxc-heading mb-3">Delivery Address</h2>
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
            </div>
          </div>
        </div>

        <div className="col-12 col-lg-4">
          <div className="nxc-card p-4">
            <h2 className="h5 nxc-heading mb-3">Order Summary</h2>
            <div className="d-flex justify-content-between small mb-2">
              <span className="text-muted">Order Number</span>
              <span className="fw-semibold nxc-mono nxc-tabular-nums">
                {order.order_number}
              </span>
            </div>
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

            <div className="d-flex justify-content-between border-top pt-3 mb-4">
              <span className="fw-bold fs-5 text-dark">Final Amount</span>
              <span className="fw-bold fs-5 text-dark nxc-tabular-nums">
                {formatPrice(order.total_amount)}
              </span>
            </div>

            <div className="d-grid gap-2">
              <Link to={`/orders/${order.id}`} className="nxc-btn nxc-btn-primary py-2">
                <span>View Order Details</span>
                <ChevronIcon direction="right" size={16} />
              </Link>
              <Link to="/orders" className="nxc-btn nxc-btn-secondary py-2">
                My Orders
              </Link>
              <Link to="/products" className="nxc-btn nxc-btn-secondary py-2">
                Continue Shopping
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default OrderConfirmationPage;
