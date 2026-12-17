import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronIcon, PackageIcon } from '../../components/common/Icons';
import OrderStatusBadge from '../../components/common/OrderStatusBadge';
import PageHeader from '../../components/common/PageHeader';
import ProductImage from '../../components/common/ProductImage';
import { SkeletonBlock, SkeletonText } from '../../components/common/Skeletons';
import { getAdminDashboard } from '../../services/orderService';
import { formatPrice } from '../../utils/formatters';

const STATUS_LABELS = [
  'PENDING',
  'CONFIRMED',
  'PROCESSING',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
];

function AdminDashboardPage() {
  const [dashboard, setDashboard] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  const loadDashboard = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage('');
    try {
      const data = await getAdminDashboard();
      setDashboard(data);
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to load admin dashboard statistics.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const salesOverview = dashboard?.sales_overview || {};
  const statusBreakdown = salesOverview.status_breakdown || {};
  const lowStockProducts = Array.isArray(dashboard?.low_stock_products)
    ? dashboard.low_stock_products
    : [];
  const recentOrders = Array.isArray(dashboard?.recent_orders)
    ? dashboard.recent_orders
    : [];

  return (
    <div>
      <PageHeader
        eyebrow="Staff Portal"
        title="Admin Dashboard"
        subtitle="Storefront health, inventory alerts, paid revenue, and recent customer orders."
        breadcrumbs={[
          { label: 'Admin Portal', to: '/admin' },
          { label: 'Dashboard' },
        ]}
        actions={
          !isLoading && !errorMessage ? (
            <button
              type="button"
              className="nxc-btn nxc-btn-secondary btn-sm py-2 px-3"
              onClick={loadDashboard}
            >
              Refresh Dashboard
            </button>
          ) : null
        }
      />

      {isLoading ? (
        <div className="d-flex flex-column gap-4" role="status" aria-live="polite">
          <span className="visually-hidden">Loading dashboard metrics...</span>
          <div className="row g-3">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="col-6 col-xl-3">
                <div className="nxc-card p-3">
                  <SkeletonText lines={2} />
                </div>
              </div>
            ))}
          </div>
          <div className="row g-4">
            <div className="col-12 col-lg-5">
              <SkeletonBlock width="100%" height="260px" rounded />
            </div>
            <div className="col-12 col-lg-7">
              <SkeletonBlock width="100%" height="260px" rounded />
            </div>
          </div>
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
            onClick={loadDashboard}
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          {/* Primary & Secondary KPI Grids */}
          <div aria-label="Admin dashboard summary metrics" className="mb-4">
            <div className="row g-3 mb-3">
              <div className="col-12 col-sm-6 col-xl-3">
                <div className="nxc-kpi-card is-success p-3 h-100">
                  <div className="nxc-label mb-1">Total Revenue</div>
                  <div className="fs-3 fw-bold text-success nxc-tabular-nums">
                    {formatPrice(dashboard?.total_revenue ?? '0.00')}
                  </div>
                  <div className="nxc-caption mt-1">
                    Paid orders only (pending COD excluded)
                  </div>
                </div>
              </div>

              <div className="col-6 col-sm-6 col-xl-3">
                <div className="nxc-kpi-card is-primary p-3 h-100">
                  <div className="nxc-label mb-1">Total Orders</div>
                  <div className="fs-3 fw-bold text-dark nxc-tabular-nums">
                    {dashboard?.total_orders ?? 0}
                  </div>
                  <div className="nxc-caption mt-1">All customer orders</div>
                </div>
              </div>

              <div className="col-6 col-sm-6 col-xl-3">
                <div className="nxc-kpi-card is-warning p-3 h-100">
                  <div className="nxc-label mb-1">Pending Orders</div>
                  <div className="fs-3 fw-bold text-warning-emphasis nxc-tabular-nums">
                    {dashboard?.pending_orders ?? 0}
                  </div>
                  <div className="nxc-caption mt-1">Awaiting confirmation</div>
                </div>
              </div>

              <div className="col-12 col-sm-6 col-xl-3">
                <div className="nxc-kpi-card is-accent p-3 h-100">
                  <div className="nxc-label mb-1">Active Products</div>
                  <div className="fs-3 fw-bold text-success nxc-tabular-nums">
                    {dashboard?.active_products ?? 0}
                  </div>
                  <div className="nxc-caption mt-1">Visible in store</div>
                </div>
              </div>
            </div>

            <div className="row g-3">
              <div className="col-6 col-md-4">
                <div className="nxc-card p-3 h-100 d-flex justify-content-between align-items-center">
                  <div>
                    <div className="nxc-caption fw-semibold">Total Products</div>
                    <div className="nxc-caption">Catalog inventory</div>
                  </div>
                  <div className="fs-4 fw-bold text-dark nxc-tabular-nums">
                    {dashboard?.total_products ?? 0}
                  </div>
                </div>
              </div>

              <div className="col-6 col-md-4">
                <div className="nxc-card p-3 h-100 d-flex justify-content-between align-items-center">
                  <div>
                    <div className="nxc-caption fw-semibold">Inactive Products</div>
                    <div className="nxc-caption">Hidden from catalog</div>
                  </div>
                  <div className="fs-4 fw-bold text-secondary nxc-tabular-nums">
                    {dashboard?.inactive_products ?? 0}
                  </div>
                </div>
              </div>

              <div className="col-12 col-md-4">
                <div className="nxc-card p-3 h-100 d-flex justify-content-between align-items-center">
                  <div>
                    <div className="nxc-caption fw-semibold">Total Categories</div>
                    <div className="nxc-caption nxc-tabular-nums">
                      Active: {dashboard?.active_categories ?? 0} &middot; Inactive:{' '}
                      {dashboard?.inactive_categories ?? 0}
                    </div>
                  </div>
                  <div className="fs-4 fw-bold text-primary nxc-tabular-nums">
                    {dashboard?.total_categories ?? 0}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Sales Overview & Low Stock */}
          <div className="row g-4 mb-4">
            <div className="col-12 col-lg-5">
              <div className="nxc-card p-4 h-100">
                <div className="d-flex justify-content-between align-items-center mb-3">
                  <h2 className="h5 nxc-heading mb-0">Sales Overview</h2>
                  <Link
                    to="/admin/orders"
                    className="small fw-semibold text-decoration-none d-inline-flex align-items-center gap-1"
                  >
                    <span>Manage Orders</span>
                    <ChevronIcon direction="right" size={14} />
                  </Link>
                </div>

                <div className="border rounded-3 p-3 mb-3 bg-light">
                  <div className="d-flex justify-content-between align-items-center mb-2">
                    <span className="small text-muted">
                      Paid Revenue (
                      <span className="nxc-tabular-nums">
                        {salesOverview.paid_orders_count ?? 0}
                      </span>{' '}
                      paid)
                    </span>
                    <span className="fw-bold text-success nxc-tabular-nums">
                      {formatPrice(salesOverview.paid_revenue ?? dashboard?.total_revenue ?? '0.00')}
                    </span>
                  </div>
                  <div className="d-flex justify-content-between align-items-center">
                    <span className="small text-muted">
                      Pending COD Value (
                      <span className="nxc-tabular-nums">
                        {salesOverview.pending_payment_orders_count ?? 0}
                      </span>{' '}
                      unpaid)
                    </span>
                    <span className="fw-semibold text-dark nxc-tabular-nums">
                      {formatPrice(salesOverview.pending_payment_amount ?? '0.00')}
                    </span>
                  </div>
                </div>

                <div className="nxc-label mb-2">Orders by Fulfillment Status</div>
                <div className="row g-2">
                  {STATUS_LABELS.map((statusCode) => (
                    <div key={statusCode} className="col-6">
                      <div className="border rounded-3 px-3 py-2 d-flex justify-content-between align-items-center bg-white">
                        <OrderStatusBadge status={statusCode} />
                        <span className="fw-bold nxc-tabular-nums">
                          {statusBreakdown[statusCode] ?? 0}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="col-12 col-lg-7">
              <div className="nxc-card p-4 h-100">
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                  <div>
                    <h2 className="h5 nxc-heading mb-0">Low-Stock Products</h2>
                    <div className="nxc-caption nxc-tabular-nums">
                      Active products with stock &le; {dashboard?.low_stock_threshold ?? 5} (
                      {dashboard?.low_stock_count ?? 0} total)
                    </div>
                  </div>
                  <Link
                    to="/admin/products"
                    className="small fw-semibold text-decoration-none d-inline-flex align-items-center gap-1"
                  >
                    <span>Manage Products</span>
                    <ChevronIcon direction="right" size={14} />
                  </Link>
                </div>

                {lowStockProducts.length === 0 ? (
                  <div className="text-muted small py-4 text-center border rounded-3 bg-light">
                    <PackageIcon size={24} className="mb-2 opacity-50" />
                    <div>All active products currently have healthy stock levels.</div>
                  </div>
                ) : (
                  <div className="table-responsive">
                    <table className="table nxc-table table-hover align-middle mb-0">
                      <thead>
                        <tr>
                          <th scope="col">Product</th>
                          <th scope="col">Category</th>
                          <th scope="col">Price</th>
                          <th scope="col" className="text-end">
                            Stock
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {lowStockProducts.map((product) => (
                          <tr key={product.id}>
                            <td>
                              <div className="d-flex align-items-center gap-2">
                                <ProductImage
                                  src={product.image}
                                  alt={product.name}
                                  fallbackLabel={product.brand || 'Item'}
                                  size="thumb-sm"
                                  className="rounded border"
                                />
                                <div className="min-w-0">
                                  <div className="fw-semibold small text-dark">
                                    {product.name}
                                  </div>
                                  <div className="nxc-caption">{product.brand}</div>
                                </div>
                              </div>
                            </td>
                            <td className="small text-muted">{product.category_name}</td>
                            <td className="small fw-semibold nxc-tabular-nums">
                              {formatPrice(product.price)}
                            </td>
                            <td className="text-end">
                              <span
                                className={`nxc-badge nxc-tabular-nums ${
                                  product.stock_quantity === 0
                                    ? 'nxc-badge-danger'
                                    : 'nxc-badge-warning'
                                }`}
                              >
                                {product.stock_quantity === 0
                                  ? 'Out of stock'
                                  : `${product.stock_quantity} left`}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Recent Orders */}
          <div className="nxc-card p-4">
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
              <h2 className="h5 nxc-heading mb-0">Recent Orders</h2>
              <Link
                to="/admin/orders"
                className="nxc-btn nxc-btn-secondary btn-sm py-1 px-3"
                style={{ minHeight: '2rem' }}
              >
                <span>View All Orders</span>
                <ChevronIcon direction="right" size={14} />
              </Link>
            </div>

            {recentOrders.length === 0 ? (
              <div className="text-muted small py-4 text-center border rounded-3 bg-light">
                No customer orders have been placed yet.
              </div>
            ) : (
              <div className="table-responsive">
                <table className="table nxc-table table-hover align-middle mb-0">
                  <thead>
                    <tr>
                      <th scope="col">Order</th>
                      <th scope="col">Customer</th>
                      <th scope="col">Date</th>
                      <th scope="col">Total</th>
                      <th scope="col">Payment</th>
                      <th scope="col">Status</th>
                      <th scope="col" className="text-end">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentOrders.map((order) => (
                      <tr key={order.id}>
                        <td className="fw-semibold text-nowrap nxc-mono nxc-tabular-nums">
                          {order.order_number}
                        </td>
                        <td>
                          <div className="small fw-semibold">{order.customer_username}</div>
                          {order.customer_email && (
                            <div className="nxc-caption">{order.customer_email}</div>
                          )}
                        </td>
                        <td className="small text-muted text-nowrap">
                          {order.created_at
                            ? new Date(order.created_at).toLocaleDateString('en-IN', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })
                            : '-'}
                        </td>
                        <td className="fw-semibold text-nowrap nxc-tabular-nums">
                          {formatPrice(order.total_amount)}
                        </td>
                        <td>
                          <OrderStatusBadge status={order.payment_status} type="payment" />
                        </td>
                        <td>
                          <OrderStatusBadge status={order.status} />
                        </td>
                        <td className="text-end text-nowrap">
                          <Link
                            to={`/admin/orders/${order.id}`}
                            className="btn btn-sm btn-outline-primary"
                          >
                            View
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export default AdminDashboardPage;
