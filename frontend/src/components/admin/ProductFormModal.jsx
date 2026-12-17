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

function specificationsToRows(specs) {
  if (!specs || typeof specs !== 'object' || Array.isArray(specs)) {
    return [];
  }
  return Object.entries(specs).map(([key, value]) => ({
    key: String(key),
    value: typeof value === 'string' ? value : JSON.stringify(value),
  }));
}

function ProductFormModal({
  product = null,
  categories = [],
  isSubmitting = false,
  serverError = '',
  onSave,
  onClose,
}) {
  const isEditing = Boolean(product);

  const [name, setName] = useState(product?.name || '');
  const [brand, setBrand] = useState(product?.brand || '');
  const [categoryId, setCategoryId] = useState(
    product?.category?.id ? String(product.category.id) : categories[0] ? String(categories[0].id) : ''
  );
  const [description, setDescription] = useState(product?.description || '');
  const [price, setPrice] = useState(product?.price ? String(product.price) : '');
  const [originalPrice, setOriginalPrice] = useState(
    product?.original_price ? String(product.original_price) : ''
  );
  const [stockQuantity, setStockQuantity] = useState(
    product?.stock_quantity !== undefined ? String(product.stock_quantity) : '0'
  );
  const [isActive, setIsActive] = useState(
    product ? Boolean(product.is_active) : true
  );
  const [warranty, setWarranty] = useState(product?.warranty || '');
  const [compatibility, setCompatibility] = useState(product?.compatibility || '');
  const [usageInstructions, setUsageInstructions] = useState(
    product?.usage_instructions || ''
  );
  const [specRows, setSpecRows] = useState(() =>
    specificationsToRows(product?.specifications)
  );
  const [imageFile, setImageFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(product?.image || '');
  const [removeImage, setRemoveImage] = useState(false);
  const [validationError, setValidationError] = useState('');
  const fileInputRef = useRef(null);
  const modalRef = useModalAccessibility({
    isOpen: true,
    isDisabled: isSubmitting,
    onClose,
  });

  useEffect(() => {
    setName(product?.name || '');
    setBrand(product?.brand || '');
    setCategoryId(
      product?.category?.id
        ? String(product.category.id)
        : categories[0]
          ? String(categories[0].id)
          : ''
    );
    setDescription(product?.description || '');
    setPrice(product?.price ? String(product.price) : '');
    setOriginalPrice(product?.original_price ? String(product.original_price) : '');
    setStockQuantity(
      product?.stock_quantity !== undefined ? String(product.stock_quantity) : '0'
    );
    setIsActive(product ? Boolean(product.is_active) : true);
    setWarranty(product?.warranty || '');
    setCompatibility(product?.compatibility || '');
    setUsageInstructions(product?.usage_instructions || '');
    setSpecRows(specificationsToRows(product?.specifications));
    setImageFile(null);
    setPreviewUrl(product?.image || '');
    setRemoveImage(false);
    setValidationError('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product]);

  useEffect(() => {
    if (!categoryId && categories.length > 0) {
      setCategoryId(String(categories[0].id));
    }
  }, [categoryId, categories]);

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

  function handleAddSpecRow() {
    setSpecRows((prev) => [...prev, { key: '', value: '' }]);
  }

  function handleSpecChange(index, field, value) {
    setSpecRows((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row))
    );
  }

  function handleRemoveSpecRow(index) {
    setSpecRows((prev) => prev.filter((_, idx) => idx !== index));
  }

  function handleSubmit(event) {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedBrand = brand.trim();
    const trimmedDescription = description.trim();
    const numericPrice = Number(price);
    const trimmedOrig = originalPrice.trim();
    const numericOriginalPrice = trimmedOrig === '' ? null : Number(trimmedOrig);
    const trimmedStock = String(stockQuantity ?? '').trim();

    if (!trimmedName) {
      setValidationError('Product name is required.');
      return;
    }
    if (!trimmedBrand) {
      setValidationError('Product brand is required.');
      return;
    }
    if (!categoryId) {
      setValidationError('Please select a category.');
      return;
    }
    if (!trimmedDescription) {
      setValidationError('Product description is required.');
      return;
    }
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      setValidationError('Price must be greater than zero.');
      return;
    }
    if (
      numericOriginalPrice !== null &&
      (!Number.isFinite(numericOriginalPrice) || numericOriginalPrice < numericPrice)
    ) {
      setValidationError('Original price must not be lower than selling price.');
      return;
    }
    if (trimmedStock === '') {
      setValidationError('Stock quantity is required.');
      return;
    }
    const numericStock = Number(trimmedStock);
    if (!Number.isInteger(numericStock) || numericStock < 0) {
      setValidationError('Stock quantity must be a whole number of 0 or greater.');
      return;
    }

    const specsObject = {};
    for (const row of specRows) {
      const k = row.key.trim();
      const v = row.value.trim();
      if (!k && !v) continue;
      if (!k) {
        setValidationError('Each specification row requires a key name.');
        return;
      }
      specsObject[k] = v;
    }

    setValidationError('');
    onSave({
      name: trimmedName,
      brand: trimmedBrand,
      category: Number(categoryId),
      description: trimmedDescription,
      price: price.trim(),
      original_price: trimmedOrig,
      stock_quantity: numericStock,
      is_active: isActive,
      warranty: warranty.trim(),
      compatibility: compatibility.trim(),
      usage_instructions: usageInstructions.trim(),
      specifications: specsObject,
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
      aria-labelledby="productModalTitle"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.5)' }}
    >
      <div className="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
        <form className="modal-content" onSubmit={handleSubmit} noValidate>
            <div className="modal-header">
              <h2 id="productModalTitle" className="modal-title h5 fw-bold">
                {isEditing ? `Edit Product: ${product.name}` : 'Add New Product'}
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

              <div className="row g-3">
                <div className="col-12 col-md-6">
                  <label htmlFor="product-name-input" className="form-label fw-semibold small">
                    Product Name *
                  </label>
                  <input
                    id="product-name-input"
                    type="text"
                    className="form-control"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={isSubmitting}
                    required
                  />
                </div>

                <div className="col-12 col-md-6">
                  <label htmlFor="product-brand-input" className="form-label fw-semibold small">
                    Brand *
                  </label>
                  <input
                    id="product-brand-input"
                    type="text"
                    className="form-control"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    disabled={isSubmitting}
                    required
                  />
                </div>

                <div className="col-12 col-md-6">
                  <label
                    htmlFor="product-category-select"
                    className="form-label fw-semibold small"
                  >
                    Category *
                  </label>
                  <select
                    id="product-category-select"
                    className="form-select"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    disabled={isSubmitting}
                    required
                  >
                    <option value="">Select a category</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={String(cat.id)}>
                        {cat.name}
                        {!cat.is_active ? ' (Inactive)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-12 col-md-6">
                  <label htmlFor="product-stock-input" className="form-label fw-semibold small">
                    Stock Quantity *
                  </label>
                  <input
                    id="product-stock-input"
                    type="number"
                    min="0"
                    step="1"
                    className="form-control"
                    value={stockQuantity}
                    onChange={(e) => setStockQuantity(e.target.value)}
                    disabled={isSubmitting}
                    required
                  />
                </div>

                <div className="col-12 col-md-6">
                  <label htmlFor="product-price-input" className="form-label fw-semibold small">
                    Selling Price (INR) *
                  </label>
                  <input
                    id="product-price-input"
                    type="number"
                    min="0.01"
                    step="0.01"
                    className="form-control"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    disabled={isSubmitting}
                    required
                  />
                </div>

                <div className="col-12 col-md-6">
                  <label
                    htmlFor="product-original-price-input"
                    className="form-label fw-semibold small"
                  >
                    Original Price (INR, optional)
                  </label>
                  <input
                    id="product-original-price-input"
                    type="number"
                    min="0.01"
                    step="0.01"
                    className="form-control"
                    value={originalPrice}
                    onChange={(e) => setOriginalPrice(e.target.value)}
                    disabled={isSubmitting}
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="product-description-input"
                  className="form-label fw-semibold small"
                >
                  Description *
                </label>
                <textarea
                  id="product-description-input"
                  rows="3"
                  className="form-control"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  disabled={isSubmitting}
                  required
                />
              </div>

              {/* Knowledge / Technical Details */}
              <div className="row g-3">
                <div className="col-12 col-md-4">
                  <label
                    htmlFor="product-warranty-input"
                    className="form-label fw-semibold small"
                  >
                    Warranty
                  </label>
                  <textarea
                    id="product-warranty-input"
                    rows="2"
                    className="form-control"
                    value={warranty}
                    onChange={(e) => setWarranty(e.target.value)}
                    disabled={isSubmitting}
                  />
                </div>

                <div className="col-12 col-md-4">
                  <label
                    htmlFor="product-compatibility-input"
                    className="form-label fw-semibold small"
                  >
                    Compatibility
                  </label>
                  <textarea
                    id="product-compatibility-input"
                    rows="2"
                    className="form-control"
                    value={compatibility}
                    onChange={(e) => setCompatibility(e.target.value)}
                    disabled={isSubmitting}
                  />
                </div>

                <div className="col-12 col-md-4">
                  <label htmlFor="product-usage-input" className="form-label fw-semibold small">
                    Usage Instructions
                  </label>
                  <textarea
                    id="product-usage-input"
                    rows="2"
                    className="form-control"
                    value={usageInstructions}
                    onChange={(e) => setUsageInstructions(e.target.value)}
                    disabled={isSubmitting}
                  />
                </div>
              </div>

              {/* Structured Specifications Editor */}
              <div className="border rounded-3 p-3 bg-light">
                <div className="d-flex justify-content-between align-items-center mb-2">
                  <span className="fw-semibold small">Specifications</span>
                  <button
                    type="button"
                    className="btn btn-outline-primary btn-sm"
                    onClick={handleAddSpecRow}
                    disabled={isSubmitting}
                  >
                    + Add Specification
                  </button>
                </div>

                {specRows.length === 0 ? (
                  <div className="small text-muted">
                    No specification rows added yet.
                  </div>
                ) : (
                  <div className="d-flex flex-column gap-2">
                    {specRows.map((row, index) => (
                      <div key={index} className="row g-2 align-items-center">
                        <div className="col-5">
                          <input
                            type="text"
                            aria-label={`Specification key ${index + 1}`}
                            className="form-control form-control-sm"
                            placeholder="e.g. RAM"
                            value={row.key}
                            onChange={(e) => handleSpecChange(index, 'key', e.target.value)}
                            disabled={isSubmitting}
                          />
                        </div>
                        <div className="col-5">
                          <input
                            type="text"
                            aria-label={`Specification value ${index + 1}`}
                            className="form-control form-control-sm"
                            placeholder="e.g. 16GB DDR5"
                            value={row.value}
                            onChange={(e) => handleSpecChange(index, 'value', e.target.value)}
                            disabled={isSubmitting}
                          />
                        </div>
                        <div className="col-2 text-end">
                          <button
                            type="button"
                            className="btn btn-outline-danger btn-sm"
                            onClick={() => handleRemoveSpecRow(index)}
                            disabled={isSubmitting}
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Image Upload */}
              <div className="nxc-modal-section">
                <label htmlFor="product-image-input" className="form-label fw-semibold small">
                  Product Image (.jpg, .png, .webp up to 5 MB)
                </label>
                <input
                  ref={fileInputRef}
                  id="product-image-input"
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
                      alt={name || 'Product preview'}
                      fallbackLabel={brand || 'Item'}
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
                  id="product-active-input"
                  type="checkbox"
                  className="form-check-input"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  disabled={isSubmitting}
                />
                <label htmlFor="product-active-input" className="form-check-label">
                  Active (available for browsing and purchase when category is active)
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
                  ? 'Saving Product...'
                  : isEditing
                    ? 'Save Changes'
                    : 'Create Product'}
              </button>
            </div>
        </form>
      </div>
    </div>
  );
}

export default ProductFormModal;
