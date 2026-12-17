import { useEffect, useRef, useState } from 'react';
import { useModalAccessibility } from '../../hooks/useModalAccessibility';

const ALLOWED_DOCUMENT_EXTENSIONS = ['.pdf', '.txt'];
const MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024;

function validateSelectedFile(file) {
  if (!file) {
    return 'Please choose a PDF or TXT file to upload.';
  }
  const name = String(file.name || '').toLowerCase();
  const hasValidExt = ALLOWED_DOCUMENT_EXTENSIONS.some((ext) => name.endsWith(ext));
  if (!hasValidExt) {
    return 'Unsupported file type. Only .pdf and .txt files are allowed.';
  }
  if (file.size <= 0) {
    return 'Selected document file cannot be empty.';
  }
  if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
    return 'Document file size must not exceed 10 MB.';
  }
  return '';
}

function DocumentUploadModal({
  products = [],
  isSubmitting = false,
  serverError = '',
  onUpload,
  onClose,
}) {
  const [productId, setProductId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [validationError, setValidationError] = useState('');
  const fileInputRef = useRef(null);
  const modalRef = useModalAccessibility({
    isOpen: true,
    isDisabled: isSubmitting,
    onClose,
  });

  useEffect(() => {
    setProductId('');
    setTitle('');
    setDescription('');
    setSelectedFile(null);
    setValidationError('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  function handleFileChange(event) {
    const file = event.target.files?.[0] || null;
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const fileError = validateSelectedFile(file);
    if (fileError) {
      setValidationError(fileError);
      setSelectedFile(null);
      event.target.value = '';
      return;
    }
    setValidationError('');
    setSelectedFile(file);
  }

  function handleClearFile() {
    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (isSubmitting) return;

    if (!String(productId).trim()) {
      setValidationError('Please select a product to associate with this document.');
      return;
    }

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setValidationError('Document title is required.');
      return;
    }

    const fileError = validateSelectedFile(selectedFile);
    if (fileError) {
      setValidationError(fileError);
      return;
    }

    setValidationError('');
    onUpload({
      product: Number(productId),
      title: trimmedTitle,
      description: description.trim(),
      file: selectedFile,
    });
  }

  return (
    <div
      ref={modalRef}
      className="modal d-block nexacart-admin-modal"
      tabIndex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="documentUploadModalTitle"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.5)' }}
    >
      <div className="modal-dialog modal-dialog-centered modal-dialog-scrollable">
        <form className="modal-content" onSubmit={handleSubmit} noValidate>
          <div className="modal-header">
            <h2 id="documentUploadModalTitle" className="modal-title h5 fw-bold">
              Upload Product Knowledge Document
            </h2>
            <button
              type="button"
              className="btn-close"
              aria-label="Close"
              onClick={onClose}
              disabled={isSubmitting}
            />
          </div>

          <div className="modal-body d-flex flex-column gap-3">
            {(validationError || serverError) && (
              <div className="alert alert-danger mb-0" role="alert">
                {validationError || serverError}
              </div>
            )}

            <div>
              <label htmlFor="document-product-select" className="form-label fw-semibold small">
                Associated Product *
              </label>
              <select
                id="document-product-select"
                className="form-select"
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                disabled={isSubmitting}
                required
              >
                <option value="">Select product...</option>
                {products.map((prod) => (
                  <option key={prod.id} value={prod.id}>
                    {prod.name}
                    {prod.is_active === false ? ' (Inactive)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="document-title-input" className="form-label fw-semibold small">
                Document Title *
              </label>
              <input
                id="document-title-input"
                type="text"
                className="form-control"
                placeholder="e.g., User Manual, Technical Specifications, Warranty Policy"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={isSubmitting}
                maxLength={255}
                required
              />
            </div>

            <div>
              <label htmlFor="document-description-input" className="form-label fw-semibold small">
                Description
              </label>
              <textarea
                id="document-description-input"
                rows="3"
                className="form-control"
                placeholder="Optional summary of topics covered in this document..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={isSubmitting}
              />
            </div>

            <div className="nxc-modal-section">
              <label htmlFor="document-file-input" className="form-label fw-semibold small">
                Document File * (.pdf or .txt, max 10 MB)
              </label>
              <input
                ref={fileInputRef}
                id="document-file-input"
                type="file"
                accept=".pdf,.txt,application/pdf,text/plain"
                className="form-control"
                onChange={handleFileChange}
                disabled={isSubmitting}
                required
              />
              {selectedFile && (
                <div className="d-flex justify-content-between align-items-center mt-2 p-2 bg-white border rounded small">
                  <span className="text-truncate me-2">
                    Selected: <strong>{selectedFile.name}</strong> (
                    <span className="nxc-tabular-nums">
                      {(selectedFile.size / 1024).toFixed(1)} KB
                    </span>
                    )
                  </span>
                  <button
                    type="button"
                    className="btn btn-outline-secondary btn-sm py-0"
                    onClick={handleClearFile}
                    disabled={isSubmitting}
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>

            <div className="alert alert-info small mb-0 py-2">
              Uploading automatically extracts text from the document. After extraction
              completes, use <strong>Index</strong> in the table or details dialog to add
              chunks to ChromaDB.
            </div>
          </div>

          <div className="modal-footer">
            <button
              type="button"
              className="btn btn-outline-secondary"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
              {isSubmitting ? 'Uploading & Extracting...' : 'Upload Document'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default DocumentUploadModal;
