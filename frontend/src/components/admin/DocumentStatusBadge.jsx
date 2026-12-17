const EXTRACTION_VARIANTS = {
  PENDING: { label: 'Pending', badgeClass: 'nxc-badge nxc-badge-neutral' },
  PROCESSING: { label: 'Processing', badgeClass: 'nxc-badge nxc-badge-accent' },
  COMPLETED: { label: 'Extracted', badgeClass: 'nxc-badge nxc-badge-success' },
  FAILED: { label: 'Extraction Failed', badgeClass: 'nxc-badge nxc-badge-danger' },
};

const INDEXING_VARIANTS = {
  PENDING: { label: 'Not Indexed', badgeClass: 'nxc-badge nxc-badge-warning' },
  PROCESSING: { label: 'Indexing', badgeClass: 'nxc-badge nxc-badge-accent' },
  INDEXED: { label: 'Indexed', badgeClass: 'nxc-badge nxc-badge-success' },
  FAILED: { label: 'Indexing Failed', badgeClass: 'nxc-badge nxc-badge-danger' },
};

function DocumentStatusBadge({ status, type = 'extraction', className = '' }) {
  const table = type === 'indexing' ? INDEXING_VARIANTS : EXTRACTION_VARIANTS;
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

export default DocumentStatusBadge;
