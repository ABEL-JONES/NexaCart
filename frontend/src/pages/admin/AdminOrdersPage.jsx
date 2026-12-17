import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AdminOrderStats from '../../components/admin/AdminOrderStats';
import { ChevronIcon, PackageIcon } from '../../components/common/Icons';
import OrderStatusBadge from '../../components/common/OrderStatusBadge';
import PageHeader from '../../components/common/PageHeader';
import { SkeletonText } from '../../components/common/Skeletons';
import {
  getAdminOrders,
  getAdminOrderSummary,
} from '../../services/orderService';
import { formatPrice } from '../../utils/formatters';

const STATUS_FILTER_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'CONFIRMED', label: 'Confirmed' },
  { value: 'PROCESSING', label: 'Processing' },
  { value: 'SHIPPED', label: 'Shipped' },
  { value: 'DELIVERED', label: 'Delivered' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

function AdminOrdersPage() {
  const [summary, setSummary] = useState(null);
  const [isLoadingSummary, setIsLoadingSummary] = useState(true);
  const [summaryError, setSummaryError] = useState('');

  const [orders, setOrders] = useState([]);
  const [isLoadingOrders, setIsLoadingOrders] = useState(true);
  const [ordersError, setOrdersError] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedSearch) {
      return undefined;
    }
    const timerId = window.setTimeout(() => {
      setDebouncedSearch(trimmed);
    }, 300);
    return () => window.clearTimeout(timerId);
  }, [searchInput, debouncedSearch]);

  const loadSummary = useCallback(async () => {
    setIsLoadingSummary(true);
    setSummaryError('');
    try {
      const data = await getAdminOrderSummary();
      setSummary(data);
    } catch (err) {
      setSummaryError(err?.message || 'Unable to load order statistics.');
    } finally {
      setIsLoadingSummary(false);
    }
  }, []);

  const loadOrders = useCallback(async () => {
    setIsLoadingOrders(true);
    setOrdersError('');
    try {
      const data = await getAdminOrders({
        search: debouncedSearch,
        status: statusFilter,
      });
      setOrders(data);
    } catch (err) {
      setOrdersError(err?.message || 'Unable to load customer orders.');
    } finally {
      setIsLoadingOrders(false);
    }
  }, [debouncedSearch, statusFilter]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  function handleSearchSubmit(event) {
    event.preventDefault();
    setDebouncedSearch(searchInput.trim());
  }

  function handleClearFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('');
  }

  function handleRefreshAll() {
    loadSummary();
    loadOrders();
  }

  const hasActiveFilters = Boolean(searchInput.trim() || debouncedSearch || statusFilter);

  return (
    <div>
      <PageHeader
        eyebrow="Order Fulfillment"
        title="Admin Order Management"
        subtitle="Monitor fulfillment metrics, search customer orders, and manage status updates."
        breadcrumbs={[
          { label: 'Admin Portal', to: '/admin' },
          { label: 'Orders' },
        ]}
        actions={
          <button
            type="button"
            className="nxc-btn nxc-btn-secondary btn-sm py-2 px-3"
            onClick={handleRefreshAll}
            disabled={isLoadingOrders || isLoadingSummary}
          >
            Refresh
          </button>
        }
      />

      {summaryError && (
        <div
          className="alert alert-warning d-flex flex-wrap justify-content-between align-items-center gap-2 mb-4"
          role="alert"
        >
          <span>{summaryError}</span>
          <button
            type="button"
            className="btn btn-outline-dark btn-sm"
            onClick={loadSummary}
          >
            Retry Stats
          </button>
        </div>
      )}

      <AdminOrderStats
        summary={summary}
        isLoading={isLoadingSummary}
        activeStatus={statusFilter}
        onSelectStatus={setStatusFilter}
      />

      {/* Search & Status Filters */}
      <div className="nxc-filter-toolbar p-3 p-md-4 mb-4">
        <form onSubmit={handleSearchSubmit} className="row g-3 align-items-end">
          <div className="col-12 col-md-5">
            <label htmlFor="admin-order-search" className="form-label fw-semibold small">
              Search Orders
            </label>
            <input
              id="admin-order-search"
              type="search"
              className="form-control nxc-input"
              placeholder="Search by order number or customer username..."
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />
          </div>

          <div className="col-12 col-sm-6 col-md-3">
            <label
              htmlFor="admin-order-status-filter"
              className="form-label fw-semibold small"
            >
              Order Status
            </label>
            <select
              id="admin-order-status-filter"
              className="form-select nxc-input"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              {STATUS_FILTER_OPTIONS.map((option) => (
                <option key={option.value || 'ALL'} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div className="col-12 col-sm-6 col-md-4 d-flex flex-wrap gap-2 justify-content-md-end">
            <button type="submit" className="nxc-btn nxc-btn-primary">
              Search
            </button>
            <button
              type="button"
              className="btn btn-outline-secondary"
              onClick={handleClearFilters}
              disabled={!hasActiveFilters}
            >
              Clear Filters
            </button>
          </div>
        </form>
      </div>

      {/* Order List */}
      {isLoadingOrders ? (
        <div className="nxc-card p-4" role="status" aria-live="polite">
          <span className="visually-hidden">Loading customer orders...</span>
          <SkeletonText lines={5} />
        </div>
      ) : ordersError ? (
        <div
          className="alert alert-danger d-flex flex-wrap justify-content-between align-items-center gap-2"
          role="alert"
        >
          <span>{ordersError}</span>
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
            <PackageIcon size={28} />
          </div>
          <h2 className="h5 nxc-heading mb-2">No Orders Found</h2>
          <p className="text-muted mb-3">
            {hasActiveFilters
              ? 'No orders matched your current search or status filters.'
              : 'No customer orders have been placed yet.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              className="btn btn-outline-primary"
              onClick={handleClearFilters}
            >
              Clear Filters
            </button>
          )}
        </div>
      ) : (
        <div className="nxc-card overflow-hidden">
          <div className="table-responsive">
            <table className="table nxc-table table-hover align-middle mb-0">
              <thead>
                <tr>
                  <th scope="col">Order</th>
                  <th scope="col">Customer</th>
                  <th scope="col">Date</th>
                  <th scope="col">Items</th>
                  <th scope="col">Total</th>
                  <th scope="col">Payment</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="text-end">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td className="fw-semibold text-nowrap nxc-mono nxc-tabular-nums">
                      {order.order_number}
                    </td>
                    <td>
                      <div className="fw-semibold text-dark">{order.customer_username}</div>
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
                    <td className="small nxc-tabular-nums">
                      {order.total_items}{' '}
                      {order.total_items === 1 ? 'item' : 'items'}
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
                        className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1"
                      >
                        <span>View Details</span>
                        <ChevronIcon direction="right" size={13} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminOrdersPage;
