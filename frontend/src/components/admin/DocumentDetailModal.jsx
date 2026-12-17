import { useModalAccessibility } from '../../hooks/useModalAccessibility';
import { formatDateTime } from '../../utils/formatters';
import DocumentStatusBadge from './DocumentStatusBadge';

function DocumentDetailModal({
  document = null,
  isLoading = false,
  errorMessage = '',
  isIndexing = false,
  isRefreshingStatus = false,
  onIndexAction,
  onRefreshStatus,
  onClose,
}) {
  const isModalOpen = Boolean(document || isLoading || errorMessage);
  const modalRef = useModalAccessibility({
    isOpen: isModalOpen,
    isDisabled: isIndexing,
    onClose,
  });

  if (!isModalOpen) {
    return null;
  }

  const canIndex = document && document.status === 'COMPLETED';
  const indexActionLabel =
    document?.indexing_status === 'FAILED'
      ? 'Retry Indexing'
      : document?.indexing_status === 'INDEXED'
        ? 'Reindex'
        : 'Index Document';

  return (
    <div
      ref={modalRef}
      className="modal d-block nexacart-admin-modal"
      tabIndex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="documentDetailModalTitle"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.5)' }}
    >
      <div className="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
        <div className="modal-content">
          <div className="modal-header">
            <h2 id="documentDetailModalTitle" className="modal-title h5 fw-bold">
              {document ? `Document Details: ${document.title}` : 'Document Details'}
            </h2>
            <button
              type="button"
              className="btn-close"
              aria-label="Close"
              onClick={onClose}
              disabled={isIndexing}
            />
          </div>

          <div className="modal-body d-flex flex-column gap-3">
            {isLoading && (
              <div className="text-center py-4">
                <div className="spinner-border text-primary mb-2" role="status">
                  <span className="visually-hidden">Loading document details...</span>
                </div>
                <p className="text-muted small mb-0">Loading document details...</p>
              </div>
            )}

            {errorMessage && (
              <div className="alert alert-danger mb-0" role="alert">
                {errorMessage}
              </div>
            )}

            {!isLoading && document && (
              <>
                <div className="row g-3 small">
                  <div className="col-sm-6">
                    <div className="text-muted">Associated Product</div>
                    <div className="fw-semibold">{document.product_name || `#${document.product}`}</div>
                  </div>
                  <div className="col-sm-6">
                    <div className="text-muted">File Name &amp; Type</div>
                    <div className="fw-semibold">
                      {document.file_name || 'N/A'}{' '}
                      <span className="badge text-bg-light border ms-1">
                        {document.file_type || 'Unknown'}
                      </span>
                      {document.page_count !== null && document.page_count !== undefined && (
                        <span className="text-muted ms-2">
                          ({document.page_count} {document.page_count === 1 ? 'page' : 'pages'})
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="col-sm-6">
                    <div className="text-muted mb-1">Extraction Status</div>
                    <DocumentStatusBadge status={document.status} type="extraction" />
                  </div>
                  <div className="col-sm-6">
                    <div className="text-muted mb-1">Indexing Status</div>
                    <div className="d-flex align-items-center flex-wrap gap-2">
                      <DocumentStatusBadge status={document.indexing_status} type="indexing" />
                      {document.indexed_at && (
                        <span className="text-muted">
                          Indexed {formatDateTime(document.indexed_at)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="col-sm-6">
                    <div className="text-muted">Uploaded By</div>
                    <div>{document.uploaded_by_username || 'Admin'}</div>
                  </div>
                  <div className="col-sm-6">
                    <div className="text-muted">Uploaded At</div>
                    <div>{formatDateTime(document.created_at)}</div>
                  </div>
                </div>

                {document.description && (
                  <div>
                    <div className="small text-muted fw-semibold mb-1">Description</div>
                    <p className="small mb-0 bg-light border rounded p-2">
                      {document.description}
                    </p>
                  </div>
                )}

                {document.error_message && (
                  <div className="alert alert-danger small mb-0" role="alert">
                    <strong>Extraction Error:</strong> {document.error_message}
                  </div>
                )}

                {document.indexing_error && (
                  <div className="alert alert-warning small mb-0" role="alert">
                    <strong>Indexing Error:</strong> {document.indexing_error}
                  </div>
                )}

                <div>
                  <div className="nxc-label mb-1">
                    Extracted Text Preview
                  </div>
                  {document.extracted_text ? (
                    <pre
                      className="small nxc-mono bg-light border rounded p-3 mb-0"
                      style={{
                        maxHeight: '240px',
                        overflowY: 'auto',
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                      }}
                    >
                      {document.extracted_text}
                    </pre>
                  ) : (
                    <div className="small text-muted bg-light border rounded p-3">
                      No extracted text available for this document.
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="modal-footer justify-content-between">
            <div className="d-flex flex-wrap gap-2">
              {document && (
                <button
                  type="button"
                  className="btn btn-outline-secondary btn-sm"
                  onClick={() => onRefreshStatus(document)}
                  disabled={isRefreshingStatus || isIndexing}
                >
                  {isRefreshingStatus ? 'Refreshing...' : 'Refresh Status'}
                </button>
              )}
              {canIndex && (
                <button
                  type="button"
                  className={`btn btn-sm ${
                    document.indexing_status === 'FAILED'
                      ? 'btn-warning'
                      : 'btn-primary'
                  }`}
                  onClick={() => onIndexAction(document)}
                  disabled={isIndexing}
                >
                  {isIndexing ? 'Indexing...' : indexActionLabel}
                </button>
              )}
            </div>
            <button
              type="button"
              className="btn btn-outline-secondary"
              onClick={onClose}
              disabled={isIndexing}
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default DocumentDetailModal;
