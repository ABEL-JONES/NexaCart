import { useCallback, useEffect, useMemo, useState } from 'react';
import DocumentDetailModal from '../../components/admin/DocumentDetailModal';
import DocumentStatusBadge from '../../components/admin/DocumentStatusBadge';
import DocumentUploadModal from '../../components/admin/DocumentUploadModal';
import {
  PackageIcon,
  TrashIcon,
  UploadIcon,
} from '../../components/common/Icons';
import PageHeader from '../../components/common/PageHeader';
import { SkeletonText } from '../../components/common/Skeletons';
import {
  deleteDocument,
  getDocumentById,
  getDocumentIndexStatus,
  getDocuments,
  indexDocument,
  reindexDocument,
  uploadDocument,
} from '../../services/documentService';
import { getProducts } from '../../services/productService';
import { formatDateTime } from '../../utils/formatters';

function AdminDocumentsPage() {
  const [documents, setDocuments] = useState([]);
  const [products, setProducts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');
  const [actionError, setActionError] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [productFilter, setProductFilter] = useState('');
  const [fileTypeFilter, setFileTypeFilter] = useState('');
  const [extractionFilter, setExtractionFilter] = useState('');
  const [indexingFilter, setIndexingFilter] = useState('');

  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const [detailDocument, setDetailDocument] = useState(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState('');

  const [indexingDocIds, setIndexingDocIds] = useState({});
  const [refreshingDocId, setRefreshingDocId] = useState(null);
  const [confirmDeleteDoc, setConfirmDeleteDoc] = useState(null);
  const [isDeletingId, setIsDeletingId] = useState(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage('');
    try {
      const [docsResult, productsResult] = await Promise.all([
        getDocuments(),
        getProducts().catch(() => []),
      ]);
      setDocuments(docsResult);
      setProducts(productsResult);
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to load product documents.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const summary = useMemo(() => {
    return documents.reduce(
      (acc, doc) => {
        acc.total += 1;
        if (doc.status === 'COMPLETED') acc.extracted += 1;
        if (doc.indexing_status === 'INDEXED') acc.indexed += 1;
        if (doc.status === 'FAILED' || doc.indexing_status === 'FAILED') acc.failed += 1;
        return acc;
      },
      { total: 0, extracted: 0, indexed: 0, failed: 0 }
    );
  }, [documents]);

  const filteredDocuments = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return documents.filter((doc) => {
      if (productFilter && String(doc.product) !== String(productFilter)) {
        return false;
      }
      if (fileTypeFilter && doc.file_type !== fileTypeFilter) {
        return false;
      }
      if (extractionFilter && doc.status !== extractionFilter) {
        return false;
      }
      if (indexingFilter && doc.indexing_status !== indexingFilter) {
        return false;
      }
      if (query) {
        const haystack = [
          doc.title,
          doc.product_name,
          doc.file_name,
          doc.description,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) {
          return false;
        }
      }
      return true;
    });
  }, [
    documents,
    searchQuery,
    productFilter,
    fileTypeFilter,
    extractionFilter,
    indexingFilter,
  ]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
      productFilter ||
      fileTypeFilter ||
      extractionFilter ||
      indexingFilter
  );

  function handleClearFilters() {
    setSearchQuery('');
    setProductFilter('');
    setFileTypeFilter('');
    setExtractionFilter('');
    setIndexingFilter('');
  }

  function mergeDocumentStatus(docId, statusPayload) {
    if (!statusPayload) return;
    setDocuments((prev) =>
      prev.map((item) =>
        item.id === docId
          ? {
              ...item,
              status: statusPayload.status ?? item.status,
              indexing_status: statusPayload.indexing_status ?? item.indexing_status,
              indexed_at: statusPayload.indexed_at ?? item.indexed_at,
              indexing_error: statusPayload.indexing_error ?? item.indexing_error,
            }
          : item
      )
    );
    setDetailDocument((prev) =>
      prev && prev.id === docId
        ? {
            ...prev,
            status: statusPayload.status ?? prev.status,
            indexing_status: statusPayload.indexing_status ?? prev.indexing_status,
            indexed_at: statusPayload.indexed_at ?? prev.indexed_at,
            indexing_error: statusPayload.indexing_error ?? prev.indexing_error,
          }
        : prev
    );
  }

  async function handleUploadDocument(payload) {
    if (isUploading) return;
    setIsUploading(true);
    setUploadError('');
    setActionSuccess('');
    setActionError('');

    try {
      const created = await uploadDocument(payload);
      setIsUploadOpen(false);
      setDocuments((prev) => [created, ...prev.filter((item) => item.id !== created.id)]);

      if (created.status === 'FAILED') {
        setActionError(
          `Document "${created.title}" was uploaded, but text extraction failed: ${
            created.error_message || 'Unsupported or unreadable file content.'
          }`
        );
      } else {
        setActionSuccess(
          `Document "${created.title}" uploaded and extracted successfully. Click Index to make it searchable by AI Assistant.`
        );
      }
    } catch (err) {
      setUploadError(err?.message || 'Unable to upload document.');
    } finally {
      setIsUploading(false);
    }
  }

  async function handleOpenDetails(doc) {
    setIsDetailOpen(true);
    setDetailDocument(doc);
    setDetailError('');
    setIsLoadingDetail(true);

    try {
      const fullDoc = await getDocumentById(doc.id);
      setDetailDocument(fullDoc);
    } catch (err) {
      setDetailError(err?.message || 'Unable to load full document details.');
    } finally {
      setIsLoadingDetail(false);
    }
  }

  function handleCloseDetails() {
    if (detailDocument && indexingDocIds[detailDocument.id]) return;
    setIsDetailOpen(false);
    setDetailDocument(null);
    setDetailError('');
  }

  async function handleIndexAction(doc) {
    if (!doc || indexingDocIds[doc.id]) return;

    setIndexingDocIds((prev) => ({ ...prev, [doc.id]: true }));
    setActionSuccess('');
    setActionError('');

    const useReindex =
      doc.indexing_status === 'FAILED' || doc.indexing_status === 'INDEXED';

    try {
      const updatedStatus = useReindex
        ? await reindexDocument(doc.id)
        : await indexDocument(doc.id);

      const refreshedStatus = await getDocumentIndexStatus(doc.id).catch(
        () => updatedStatus
      );
      mergeDocumentStatus(doc.id, refreshedStatus);
      setActionSuccess(
        `Document "${doc.title}" indexed successfully into the knowledge base.`
      );
    } catch (err) {
      const failureData = err?.data;
      if (failureData && typeof failureData === 'object') {
        mergeDocumentStatus(doc.id, failureData);
      } else {
        const latest = await getDocumentIndexStatus(doc.id).catch(() => null);
        if (latest) {
          mergeDocumentStatus(doc.id, latest);
        }
      }
      setActionError(
        err?.message ||
          failureData?.indexing_error ||
          `Unable to index document "${doc.title}".`
      );
    } finally {
      setIndexingDocIds((prev) => {
        const next = { ...prev };
        delete next[doc.id];
        return next;
      });
    }
  }

  async function handleRefreshStatus(doc) {
    if (!doc || refreshingDocId === doc.id) return;
    setRefreshingDocId(doc.id);
    setActionError('');

    try {
      const statusPayload = await getDocumentIndexStatus(doc.id);
      mergeDocumentStatus(doc.id, statusPayload);
    } catch (err) {
      setActionError(
        err?.message || `Unable to refresh indexing status for "${doc.title}".`
      );
    } finally {
      setRefreshingDocId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDeleteDoc || isDeletingId) return;
    const target = confirmDeleteDoc;
    setIsDeletingId(target.id);
    setActionSuccess('');
    setActionError('');

    try {
      await deleteDocument(target.id);
      setDocuments((prev) => prev.filter((item) => item.id !== target.id));
      if (detailDocument?.id === target.id) {
        setIsDetailOpen(false);
        setDetailDocument(null);
      }
      setConfirmDeleteDoc(null);
      setActionSuccess(`Document "${target.title}" deleted successfully.`);
    } catch (err) {
      setActionError(err?.message || `Unable to delete document "${target.title}".`);
      setConfirmDeleteDoc(null);
    } finally {
      setIsDeletingId(null);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Knowledge Base"
        title="Document Management"
        subtitle="Upload product manuals, review extracted text, and manage ChromaDB indexing for the AI Assistant."
        breadcrumbs={[
          { label: 'Admin Portal', to: '/admin' },
          { label: 'Documents' },
        ]}
        actions={
          <div className="d-flex flex-wrap gap-2">
            <button
              type="button"
              className="nxc-btn nxc-btn-secondary btn-sm py-2 px-3"
              onClick={loadData}
              disabled={isLoading}
            >
              {isLoading ? 'Refreshing...' : 'Refresh List'}
            </button>
            <button
              type="button"
              className="nxc-btn nxc-btn-primary btn-sm py-2 px-3"
              onClick={() => {
                setUploadError('');
                setIsUploadOpen(true);
              }}
            >
              <UploadIcon size={15} />
              <span>+ Upload Document</span>
            </button>
          </div>
        }
      />

      {/* Summary metrics bar */}
      <div className="row g-3 mb-4">
        <div className="col-6 col-md-3">
          <div className="nxc-kpi-card p-3 h-100">
            <div className="nxc-label mb-1">Total Documents</div>
            <div className="h4 fw-bold mb-0 nxc-tabular-nums">{summary.total}</div>
          </div>
        </div>
        <div className="col-6 col-md-3">
          <div className="nxc-kpi-card is-primary p-3 h-100">
            <div className="nxc-label mb-1">Text Extracted</div>
            <div className="h4 fw-bold text-primary mb-0 nxc-tabular-nums">
              {summary.extracted}
            </div>
          </div>
        </div>
        <div className="col-6 col-md-3">
          <div className="nxc-kpi-card is-success p-3 h-100">
            <div className="nxc-label mb-1">Indexed in ChromaDB</div>
            <div className="h4 fw-bold text-success mb-0 nxc-tabular-nums">
              {summary.indexed}
            </div>
          </div>
        </div>
        <div className="col-6 col-md-3">
          <div className="nxc-kpi-card is-danger p-3 h-100">
            <div className="nxc-label mb-1">Needs Attention</div>
            <div className="h4 fw-bold text-danger mb-0 nxc-tabular-nums">
              {summary.failed}
            </div>
          </div>
        </div>
      </div>

      {actionSuccess && (
        <div className="alert alert-success mb-4" role="status">
          {actionSuccess}
        </div>
      )}

      {actionError && (
        <div className="alert alert-danger mb-4" role="alert">
          {actionError}
        </div>
      )}

      {confirmDeleteDoc && (
        <div
          className="nexacart-card p-3 p-md-4 border-danger mb-4 shadow-sm"
          role="alertdialog"
          aria-labelledby="delete-document-title"
        >
          <h2 id="delete-document-title" className="h6 fw-bold text-danger mb-2">
            Confirm Document Deletion: {confirmDeleteDoc.title}
          </h2>
          <p className="small text-muted mb-3">
            Are you sure you want to delete this document for{' '}
            <strong>{confirmDeleteDoc.product_name || `Product #${confirmDeleteDoc.product}`}</strong>?
            Its stored file and ChromaDB vector chunks will be permanently removed.
          </p>
          <div className="d-flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={handleConfirmDelete}
              disabled={isDeletingId === confirmDeleteDoc.id}
            >
              {isDeletingId === confirmDeleteDoc.id ? 'Deleting...' : 'Confirm Delete'}
            </button>
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm"
              onClick={() => setConfirmDeleteDoc(null)}
              disabled={isDeletingId === confirmDeleteDoc.id}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Search & filter toolbar */}
      <div className="nxc-filter-toolbar p-3 p-md-4 mb-4">
        <div className="row g-2 align-items-end">
          <div className="col-12 col-md-4">
            <label htmlFor="admin-doc-search" className="form-label small fw-semibold mb-1">
              Search
            </label>
            <input
              id="admin-doc-search"
              type="search"
              className="form-control nxc-input"
              placeholder="Title, product name, or file name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="col-6 col-md-2">
            <label htmlFor="admin-doc-product" className="form-label small fw-semibold mb-1">
              Product
            </label>
            <select
              id="admin-doc-product"
              className="form-select nxc-input"
              value={productFilter}
              onChange={(e) => setProductFilter(e.target.value)}
            >
              <option value="">All Products</option>
              {products.map((prod) => (
                <option key={prod.id} value={prod.id}>
                  {prod.name}
                </option>
              ))}
            </select>
          </div>

          <div className="col-6 col-md-2">
            <label htmlFor="admin-doc-type" className="form-label small fw-semibold mb-1">
              File Type
            </label>
            <select
              id="admin-doc-type"
              className="form-select nxc-input"
              value={fileTypeFilter}
              onChange={(e) => setFileTypeFilter(e.target.value)}
            >
              <option value="">All Types</option>
              <option value="PDF">PDF</option>
              <option value="TXT">TXT</option>
            </select>
          </div>

          <div className="col-6 col-md-2">
            <label htmlFor="admin-doc-extraction" className="form-label small fw-semibold mb-1">
              Extraction
            </label>
            <select
              id="admin-doc-extraction"
              className="form-select nxc-input"
              value={extractionFilter}
              onChange={(e) => setExtractionFilter(e.target.value)}
            >
              <option value="">All Extraction</option>
              <option value="PENDING">Pending</option>
              <option value="PROCESSING">Processing</option>
              <option value="COMPLETED">Extracted</option>
              <option value="FAILED">Failed</option>
            </select>
          </div>

          <div className="col-6 col-md-2">
            <label htmlFor="admin-doc-indexing" className="form-label small fw-semibold mb-1">
              Indexing
            </label>
            <select
              id="admin-doc-indexing"
              className="form-select nxc-input"
              value={indexingFilter}
              onChange={(e) => setIndexingFilter(e.target.value)}
            >
              <option value="">All Indexing</option>
              <option value="PENDING">Not Indexed</option>
              <option value="PROCESSING">Indexing</option>
              <option value="INDEXED">Indexed</option>
              <option value="FAILED">Failed</option>
            </select>
          </div>
        </div>

        {hasActiveFilters && (
          <div className="mt-3 d-flex justify-content-between align-items-center">
            <span className="nxc-caption nxc-tabular-nums">
              Showing {filteredDocuments.length} of {documents.length} documents
            </span>
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm"
              onClick={handleClearFilters}
            >
              Clear Filters
            </button>
          </div>
        )}
      </div>

      {/* Document Table States */}
      {isLoading ? (
        <div className="nxc-card p-4" role="status" aria-live="polite">
          <span className="visually-hidden">Loading documents...</span>
          <SkeletonText lines={5} />
        </div>
      ) : errorMessage ? (
        <div className="alert alert-danger d-flex flex-wrap justify-content-between align-items-center gap-2">
          <span>{errorMessage}</span>
          <button
            type="button"
            className="btn btn-outline-danger btn-sm"
            onClick={loadData}
          >
            Retry
          </button>
        </div>
      ) : filteredDocuments.length === 0 ? (
        <div className="nxc-card p-5 text-center">
          <div className="d-inline-flex align-items-center justify-content-center rounded-circle p-3 mb-3 bg-light text-muted">
            <PackageIcon size={28} />
          </div>
          <h2 className="h5 nxc-heading mb-2">
            {documents.length === 0
              ? 'No documents uploaded yet'
              : 'No documents match your filters'}
          </h2>
          <p className="text-muted mb-3">
            {documents.length === 0
              ? 'Upload PDF or TXT product manuals and warranty sheets to power the AI Assistant.'
              : 'Try adjusting your search query or clearing active status filters.'}
          </p>
          {documents.length === 0 ? (
            <button
              type="button"
              className="nxc-btn nxc-btn-primary btn-sm"
              onClick={() => {
                setUploadError('');
                setIsUploadOpen(true);
              }}
            >
              Upload First Document
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-outline-primary btn-sm"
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
                  <th>Document</th>
                  <th>Product</th>
                  <th>Type</th>
                  <th>Uploaded</th>
                  <th>Extraction</th>
                  <th>Indexing</th>
                  <th className="text-end">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredDocuments.map((doc) => {
                  const isDocIndexing = Boolean(indexingDocIds[doc.id]);
                  const isDocRefreshing = refreshingDocId === doc.id;
                  const canIndex = doc.status === 'COMPLETED';
                  const indexButtonLabel =
                    doc.indexing_status === 'FAILED'
                      ? 'Retry Indexing'
                      : doc.indexing_status === 'INDEXED'
                        ? 'Reindex'
                        : 'Index';

                  return (
                    <tr key={doc.id}>
                      <td style={{ minWidth: '200px' }}>
                        <div className="fw-semibold text-dark">{doc.title}</div>
                        <div
                          className="nxc-caption nxc-mono text-truncate"
                          style={{ maxWidth: '240px' }}
                        >
                          {doc.file_name || 'No file name'}
                        </div>
                      </td>
                      <td className="small fw-medium">
                        {doc.product_name || `Product #${doc.product}`}
                      </td>
                      <td>
                        <span className="nxc-badge nxc-badge-neutral">
                          {doc.file_type || 'Unknown'}
                        </span>
                        {doc.page_count !== null && doc.page_count !== undefined && (
                          <div className="nxc-caption nxc-tabular-nums mt-1">
                            {doc.page_count} {doc.page_count === 1 ? 'pg' : 'pgs'}
                          </div>
                        )}
                      </td>
                      <td className="nxc-caption nxc-tabular-nums text-nowrap">
                        {formatDateTime(doc.created_at)}
                      </td>
                      <td>
                        <DocumentStatusBadge status={doc.status} type="extraction" />
                        {doc.error_message && (
                          <div
                            className="nxc-caption text-danger mt-1 text-truncate"
                            style={{ maxWidth: '180px' }}
                            title={doc.error_message}
                          >
                            {doc.error_message}
                          </div>
                        )}
                      </td>
                      <td>
                        <DocumentStatusBadge status={doc.indexing_status} type="indexing" />
                        {doc.indexing_error && (
                          <div
                            className="nxc-caption text-danger mt-1 text-truncate"
                            style={{ maxWidth: '180px' }}
                            title={doc.indexing_error}
                          >
                            {doc.indexing_error}
                          </div>
                        )}
                      </td>
                      <td className="text-end">
                        <div className="d-inline-flex flex-wrap justify-content-end gap-1">
                          <button
                            type="button"
                            className="btn btn-outline-secondary btn-sm"
                            onClick={() => handleOpenDetails(doc)}
                          >
                            Details
                          </button>

                          {canIndex && (
                            <button
                              type="button"
                              className={`btn btn-sm ${
                                doc.indexing_status === 'FAILED'
                                  ? 'btn-warning'
                                  : doc.indexing_status === 'INDEXED'
                                    ? 'btn-outline-primary'
                                    : 'btn-primary'
                              }`}
                              onClick={() => handleIndexAction(doc)}
                              disabled={isDocIndexing || isDeletingId === doc.id}
                            >
                              {isDocIndexing ? 'Indexing...' : indexButtonLabel}
                            </button>
                          )}

                          <button
                            type="button"
                            className="btn btn-outline-secondary btn-sm"
                            onClick={() => handleRefreshStatus(doc)}
                            disabled={isDocRefreshing || isDocIndexing}
                            aria-label={`Refresh status for ${doc.title}`}
                          >
                            {isDocRefreshing ? 'Refreshing...' : 'Refresh Status'}
                          </button>

                          <button
                            type="button"
                            className="btn btn-outline-danger btn-sm d-inline-flex align-items-center gap-1"
                            onClick={() => setConfirmDeleteDoc(doc)}
                            disabled={isDocIndexing || isDeletingId === doc.id}
                          >
                            <TrashIcon size={13} />
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {isUploadOpen && (
        <DocumentUploadModal
          products={products}
          isSubmitting={isUploading}
          serverError={uploadError}
          onUpload={handleUploadDocument}
          onClose={() => {
            if (!isUploading) {
              setIsUploadOpen(false);
              setUploadError('');
            }
          }}
        />
      )}

      {isDetailOpen && (
        <DocumentDetailModal
          document={detailDocument}
          isLoading={isLoadingDetail}
          errorMessage={detailError}
          isIndexing={Boolean(detailDocument && indexingDocIds[detailDocument.id])}
          isRefreshingStatus={Boolean(
            detailDocument && refreshingDocId === detailDocument.id
          )}
          onIndexAction={handleIndexAction}
          onRefreshStatus={handleRefreshStatus}
          onClose={handleCloseDetails}
        />
      )}
    </div>
  );
}

export default AdminDocumentsPage;
