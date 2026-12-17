const STAT_CARDS = [
  { key: 'total_orders', label: 'Total Orders', status: '', accent: 'text-dark' },
  { key: 'pending_orders', label: 'Pending', status: 'PENDING', accent: 'text-secondary' },
  { key: 'confirmed_orders', label: 'Confirmed', status: 'CONFIRMED', accent: 'text-info-emphasis' },
  { key: 'processing_orders', label: 'Processing', status: 'PROCESSING', accent: 'text-primary' },
  { key: 'shipped_orders', label: 'Shipped', status: 'SHIPPED', accent: 'text-primary' },
  { key: 'delivered_orders', label: 'Delivered', status: 'DELIVERED', accent: 'text-success' },
  { key: 'cancelled_orders', label: 'Cancelled', status: 'CANCELLED', accent: 'text-danger' },
];

function AdminOrderStats({
  summary,
  isLoading = false,
  activeStatus = '',
  onSelectStatus,
}) {
  return (
    <div className="row g-2 mb-4" aria-label="Admin order statistics">
      {STAT_CARDS.map((card) => {
        const isActive = activeStatus === card.status;
        const rawValue = summary?.[card.key];
        const displayValue =
          isLoading && rawValue === undefined ? '—' : Number(rawValue ?? 0);

        return (
          <div key={card.key} className="col-6 col-sm-4 col-md-3 col-xl">
            <button
              type="button"
              onClick={() => onSelectStatus?.(card.status)}
              aria-pressed={isActive}
              className={`nxc-admin-stat-btn w-100 h-100 p-3 text-start ${
                isActive ? 'is-active' : ''
              }`}
            >
              <div className="nxc-caption fw-semibold mb-1">{card.label}</div>
              <div className={`fs-4 fw-bold nxc-tabular-nums ${card.accent}`}>
                {displayValue}
              </div>
            </button>
          </div>
        );
      })}
    </div>
  );
}

export default AdminOrderStats;
