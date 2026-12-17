import { useEffect, useRef, useState } from 'react';
import { useModalAccessibility } from '../../hooks/useModalAccessibility';
import ProductImage from '../common/ProductImage';

const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];
const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;

function validateImageSelection(file) {
  if (!file) return '';
  const name = String(file.name || '').toLowerCase();
  const hasValidExt = ALLOWED_EXTENSIONS.some((ext) => name.endsWith(ext));
  if (!hasValidExt) {
    return 'Unsupported image format. Allowed: .jpg, .jpeg, .png, .webp.';
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return 'Image file size must not exceed 5 MB.';
  }
  return '';
}

function CategoryFormModal({
  category = null,
  isSubmitting = false,
  serverError = '',
  onSave,
  onClose,
}) {
  const isEditing = Boolean(category);

  const [name, setName] = useState(category?.name || '');
  const [description, setDescription] = useState(category?.description || '');
  const [isActive, setIsActive] = useState(
    category ? Boolean(category.is_active) : true
  );
  const [imageFile, setImageFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(category?.image || '');
  const [removeImage, setRemoveImage] = useState(false);
  const [validationError, setValidationError] = useState('');
  const fileInputRef = useRef(null);
  const modalRef = useModalAccessibility({
    isOpen: true,
    isDisabled: isSubmitting,
    onClose,
  });

  useEffect(() => {
    setName(category?.name || '');
    setDescription(category?.description || '');
    setIsActive(category ? Boolean(category.is_active) : true);
    setImageFile(null);
    setPreviewUrl(category?.image || '');
    setRemoveImage(false);
    setValidationError('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [category]);

  useEffect(() => {
    return () => {
      if (
        previewUrl &&
        previewUrl.startsWith('blob:') &&
        typeof URL.revokeObjectURL === 'function'
      ) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  function handleFileChange(event) {
    const file = event.target.files?.[0] || null;
    if (!file) {
      setImageFile(null);
      return;
    }
    const fileError = validateImageSelection(file);
    if (fileError) {
      setValidationError(fileError);
      event.target.value = '';
      return;
    }

    setValidationError('');
    setImageFile(file);
    setRemoveImage(false);
    if (typeof URL.createObjectURL === 'function') {
      setPreviewUrl(URL.createObjectURL(file));
    }
  }

  function handleRemoveImage() {
    setImageFile(null);
    setPreviewUrl('');
    setRemoveImage(true);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setValidationError('Category name is required.');
      return;
    }
    setValidationError('');
    onSave({
      name: trimmedName,
      description: description.trim(),
      is_active: isActive,
      image: imageFile,
      removeImage: !imageFile && removeImage,
    });
  }

  return (
    <div
      ref={modalRef}
      className="modal d-block nexacart-admin-modal"
      tabIndex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="categoryModalTitle"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.5)' }}
    >
      <div className="modal-dialog modal-dialog-centered modal-dialog-scrollable">
        <form className="modal-content" onSubmit={handleSubmit} noValidate>
            <div className="modal-header">
              <h2 id="categoryModalTitle" className="modal-title h5 fw-bold">
                {isEditing ? `Edit Category: ${category.name}` : 'Add New Category'}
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
                <label htmlFor="category-name-input" className="form-label fw-semibold small">
                  Category Name *
                </label>
                <input
                  id="category-name-input"
                  type="text"
                  className="form-control"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={isSubmitting}
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="category-description-input"
                  className="form-label fw-semibold small"
                >
                  Description
                </label>
                <textarea
                  id="category-description-input"
                  rows="3"
                  className="form-control"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  disabled={isSubmitting}
                />
              </div>

              <div>
                <label htmlFor="category-image-input" className="form-label fw-semibold small">
                  Category Image (.jpg, .png, .webp up to 5 MB)
                </label>
                <input
                  ref={fileInputRef}
                  id="category-image-input"
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp"
                  className="form-control"
                  onChange={handleFileChange}
                  disabled={isSubmitting}
                />
                {previewUrl && (
                  <div className="mt-3 d-flex align-items-center gap-3">
                    <ProductImage
                      src={previewUrl}
                      alt={name || 'Category preview'}
                      fallbackLabel="Category"
                      size="thumb-md"
                      className="rounded border"
                    />
                    <button
                      type="button"
                      className="btn btn-outline-danger btn-sm"
                      onClick={handleRemoveImage}
                      disabled={isSubmitting}
                    >
                      Remove Image
                    </button>
                  </div>
                )}
              </div>

              <div className="form-check">
                <input
                  id="category-active-input"
                  type="checkbox"
                  className="form-check-input"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  disabled={isSubmitting}
                />
                <label htmlFor="category-active-input" className="form-check-label">
                  Active (visible in storefront navigation)
                </label>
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
                {isSubmitting
                  ? 'Saving Category...'
                  : isEditing
                    ? 'Save Changes'
                    : 'Create Category'}
              </button>
            </div>
        </form>
      </div>
    </div>
  );
}

export default CategoryFormModal;
