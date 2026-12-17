const ORDER_STATUS_VARIANTS = {
  PENDING: { label: 'Pending', badgeClass: 'nxc-badge nxc-badge-neutral' },
  CONFIRMED: { label: 'Confirmed', badgeClass: 'nxc-badge nxc-badge-accent' },
  PROCESSING: { label: 'Processing', badgeClass: 'nxc-badge nxc-badge-primary' },
  SHIPPED: { label: 'Shipped', badgeClass: 'nxc-badge nxc-badge-primary' },
  DELIVERED: { label: 'Delivered', badgeClass: 'nxc-badge nxc-badge-success' },
  CANCELLED: { label: 'Cancelled', badgeClass: 'nxc-badge nxc-badge-danger' },
};

const PAYMENT_STATUS_VARIANTS = {
  PENDING: { label: 'Pending', badgeClass: 'nxc-badge nxc-badge-warning' },
  PAID: { label: 'Paid', badgeClass: 'nxc-badge nxc-badge-success' },
  FAILED: { label: 'Failed', badgeClass: 'nxc-badge nxc-badge-danger' },
  REFUNDED: { label: 'Refunded', badgeClass: 'nxc-badge nxc-badge-accent' },
};

function OrderStatusBadge({ status, type = 'order', className = '' }) {
  const table = type === 'payment' ? PAYMENT_STATUS_VARIANTS : ORDER_STATUS_VARIANTS;
  const entry = table[status] || {
    label: status || 'Unknown',
    badgeClass: 'nxc-badge nxc-badge-neutral',
  };

  return (
    <span className={`badge ${entry.badgeClass} ${className}`.trim()}>
      {entry.label}
    </span>
  );
}

export default OrderStatusBadge;
