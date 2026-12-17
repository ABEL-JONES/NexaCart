import { useCallback, useEffect, useState } from 'react';
import ProductFormModal from '../../components/admin/ProductFormModal';
import { EditIcon, PackageIcon, TrashIcon } from '../../components/common/Icons';
import PageHeader from '../../components/common/PageHeader';
import ProductImage from '../../components/common/ProductImage';
import { SkeletonText } from '../../components/common/Skeletons';
import { getCategories } from '../../services/categoryService';
import {
  createProduct,
  deleteProduct,
  getProductById,
  getProducts,
  updateProduct,
} from '../../services/productService';
import { formatPrice } from '../../utils/formatters';

const SORT_OPTIONS = [
  { value: '-created_at', label: 'Newest First' },
  { value: 'price', label: 'Price: Low to High' },
  { value: '-price', label: 'Price: High to Low' },
  { value: 'name', label: 'Name: A to Z' },
  { value: 'stock_quantity', label: 'Stock: Low to High' },
];

function AdminProductsPage() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');
  const [actionError, setActionError] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [stockFilter, setStockFilter] = useState('');
  const [ordering, setOrdering] = useState('-created_at');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [loadingEditId, setLoadingEditId] = useState(null);
  const [isSubmittingModal, setIsSubmittingModal] = useState(false);
  const [modalError, setModalError] = useState('');

  const [confirmDeleteProduct, setConfirmDeleteProduct] = useState(null);
  const [isDeletingId, setIsDeletingId] = useState(null);
  const [togglingId, setTogglingId] = useState(null);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedSearch) return undefined;
    const timer = window.setTimeout(() => {
      setDebouncedSearch(trimmed);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, debouncedSearch]);

  const loadCategories = useCallback(async () => {
    try {
      const list = await getCategories();
      setCategories(list);
    } catch {
      setCategories([]);
    }
  }, []);

  const loadProducts = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage('');
    try {
      const list = await getProducts({
        search: debouncedSearch,
        category: categoryFilter,
        isActive: statusFilter,
        lowStock: stockFilter,
        ordering,
      });
      setProducts(list);
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to load products.');
    } finally {
      setIsLoading(false);
    }
  }, [debouncedSearch, categoryFilter, statusFilter, stockFilter, ordering]);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  function openCreateModal() {
    setEditingProduct(null);
    setModalError('');
    setIsModalOpen(true);
  }

  async function openEditModal(product) {
    setLoadingEditId(product.id);
    setActionError('');
    setModalError('');
    try {
      const fullProduct = await getProductById(product.id);
      setEditingProduct(fullProduct);
      setIsModalOpen(true);
    } catch (err) {
      setActionError(err?.message || 'Unable to load full product details for editing.');
    } finally {
      setLoadingEditId(null);
    }
  }

  function closeModal() {
    if (isSubmittingModal) return;
    setIsModalOpen(false);
    setEditingProduct(null);
    setModalError('');
  }

  async function handleSaveProduct(payload) {
    setIsSubmittingModal(true);
    setModalError('');
    setActionSuccess('');
    setActionError('');

    try {
      if (editingProduct) {
        await updateProduct(editingProduct.id, payload);
        setActionSuccess(`Product "${payload.name}" updated successfully.`);
      } else {
        await createProduct(payload);
        setActionSuccess(`Product "${payload.name}" created successfully.`);
      }
      setIsModalOpen(false);
      setEditingProduct(null);
      await loadProducts();
    } catch (err) {
      setModalError(err?.message || 'Unable to save product.');
    } finally {
      setIsSubmittingModal(false);
    }
  }

  async function handleToggleActive(product) {
    if (togglingId === product.id) return;
    setTogglingId(product.id);
    setActionSuccess('');
    setActionError('');

    try {
      const updated = await updateProduct(product.id, {
        is_active: !product.is_active,
      });
      setActionSuccess(
        `Product "${updated.name}" is now ${updated.is_active ? 'active' : 'inactive'}.`
      );
      await loadProducts();
    } catch (err) {
      setActionError(err?.message || 'Unable to update product status.');
    } finally {
      setTogglingId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDeleteProduct || isDeletingId) return;
    setIsDeletingId(confirmDeleteProduct.id);
    setActionSuccess('');
    setActionError('');

    try {
      await deleteProduct(confirmDeleteProduct.id);
      setActionSuccess(`Product "${confirmDeleteProduct.name}" deleted successfully.`);
      setConfirmDeleteProduct(null);
      await loadProducts();
    } catch (err) {
      setActionError(err?.message || 'Unable to delete product.');
      setConfirmDeleteProduct(null);
    } finally {
      setIsDeletingId(null);
    }
  }

  function handleClearFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setCategoryFilter('');
    setStatusFilter('');
    setStockFilter('');
    setOrdering('-created_at');
  }

  const hasActiveFilters = Boolean(
    searchInput.trim() ||
      debouncedSearch ||
      categoryFilter ||
      statusFilter !== '' ||
      stockFilter !== '' ||
      ordering !== '-created_at'
  );

  return (
    <div>
      <PageHeader
        eyebrow="Catalog Inventory"
        title="Product Management"
        subtitle="Manage catalog products, pricing, inventory levels, specifications, and product images."
        breadcrumbs={[
          { label: 'Admin Portal', to: '/admin' },
          { label: 'Products' },
        ]}
        actions={
          <button
            type="button"
            className="nxc-btn nxc-btn-primary py-2 px-3"
            onClick={openCreateModal}
          >
            + Add Product
          </button>
        }
      />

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

      {confirmDeleteProduct && (
        <div
          className="nxc-card p-3 p-md-4 border-danger mb-4"
          role="alertdialog"
          aria-labelledby="delete-product-title"
        >
          <h2 id="delete-product-title" className="h6 fw-bold text-danger mb-2">
            Confirm Product Deletion: {confirmDeleteProduct.name}
          </h2>
          <p className="small text-muted mb-3">
            Are you sure you want to delete this product? Historical order snapshots will
            be preserved, while catalog listing and associated documents will be removed.
          </p>
          <div className="d-flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={handleConfirmDelete}
              disabled={isDeletingId === confirmDeleteProduct.id}
            >
              {isDeletingId === confirmDeleteProduct.id
                ? 'Deleting...'
                : 'Confirm Delete'}
            </button>
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm"
              onClick={() => setConfirmDeleteProduct(null)}
              disabled={isDeletingId === confirmDeleteProduct.id}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Search & Filters Toolbar */}
      <div className="nxc-filter-toolbar p-3 p-md-4 mb-4">
        <div className="row g-3 align-items-end">
          <div className="col-12 col-md-4">
            <label htmlFor="admin-product-search" className="form-label fw-semibold small">
              Search Products
            </label>
            <input
              id="admin-product-search"
              type="search"
              className="form-control nxc-input"
              placeholder="Search by product name or brand..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>

          <div className="col-6 col-md-2">
            <label htmlFor="admin-product-category" className="form-label fw-semibold small">
              Category
            </label>
            <select
              id="admin-product-category"
              className="form-select nxc-input"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="">All Categories</option>
              {categories.map((cat) => (
                <option key={cat.id} value={String(cat.id)}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div className="col-6 col-md-2">
            <label htmlFor="admin-product-status" className="form-label fw-semibold small">
              Status
            </label>
            <select
              id="admin-product-status"
              className="form-select nxc-input"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All Statuses</option>
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </select>
          </div>

          <div className="col-6 col-md-2">
            <label htmlFor="admin-product-stock" className="form-label fw-semibold small">
              Stock
            </label>
            <select
              id="admin-product-stock"
              className="form-select nxc-input"
              value={stockFilter}
              onChange={(e) => setStockFilter(e.target.value)}
            >
              <option value="">All Stock</option>
              <option value="true">Low Stock (&le; 5)</option>
            </select>
          </div>

          <div className="col-6 col-md-2">
            <label htmlFor="admin-product-sort" className="form-label fw-semibold small">
              Sort By
            </label>
            <select
              id="admin-product-sort"
              className="form-select nxc-input"
              value={ordering}
              onChange={(e) => setOrdering(e.target.value)}
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="col-12 d-flex flex-wrap justify-content-between align-items-center gap-2 pt-1">
            <span className="nxc-caption nxc-tabular-nums">
              {!isLoading && `${products.length} ${products.length === 1 ? 'product' : 'products'}`}
            </span>
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm"
              onClick={handleClearFilters}
              disabled={!hasActiveFilters}
            >
              Clear Filters
            </button>
          </div>
        </div>
      </div>

      {/* Product Table */}
      {isLoading ? (
        <div className="nxc-card p-4" role="status" aria-live="polite">
          <span className="visually-hidden">Loading products...</span>
          <SkeletonText lines={5} />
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
            onClick={loadProducts}
          >
            Retry
          </button>
        </div>
      ) : products.length === 0 ? (
        <div className="nxc-card p-5 text-center">
          <div className="d-inline-flex align-items-center justify-content-center rounded-circle p-3 mb-3 bg-light text-muted">
            <PackageIcon size={28} />
          </div>
          <h2 className="h5 nxc-heading mb-2">No Products Found</h2>
          <p className="text-muted mb-3">
            {hasActiveFilters
              ? 'No products matched your current search or filter settings.'
              : 'Add your first product to populate the storefront.'}
          </p>
          {hasActiveFilters ? (
            <button
              type="button"
              className="btn btn-outline-primary"
              onClick={handleClearFilters}
            >
              Clear Filters
            </button>
          ) : (
            <button
              type="button"
              className="nxc-btn nxc-btn-primary"
              onClick={openCreateModal}
            >
              + Add Product
            </button>
          )}
        </div>
      ) : (
        <div className="nxc-card overflow-hidden">
          <div className="table-responsive">
            <table className="table nxc-table table-hover align-middle mb-0">
              <thead>
                <tr>
                  <th scope="col">Product</th>
                  <th scope="col">Category</th>
                  <th scope="col">Price</th>
                  <th scope="col">Stock</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="text-end">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {products.map((product) => (
                  <tr key={product.id}>
                    <td>
                      <div className="d-flex align-items-center gap-3">
                        <ProductImage
                          src={product.image}
                          alt={product.name}
                          fallbackLabel={product.brand || 'Item'}
                          size="thumb-sm"
                          className="rounded border"
                        />
                        <div className="min-w-0">
                          <div className="fw-semibold text-dark">{product.name}</div>
                          <div className="nxc-caption">{product.brand}</div>
                        </div>
                      </div>
                    </td>
                    <td className="small">
                      <span>{product.category?.name || 'Uncategorized'}</span>
                      {product.category && product.category.is_active === false && (
                        <span className="nxc-badge nxc-badge-warning ms-2">
                          Category Inactive
                        </span>
                      )}
                    </td>
                    <td className="text-nowrap nxc-tabular-nums">
                      <div className="fw-semibold">{formatPrice(product.price)}</div>
                      {product.original_price && (
                        <div className="nxc-caption text-decoration-line-through">
                          {formatPrice(product.original_price)}
                        </div>
                      )}
                    </td>
                    <td>
                      <span
                        className={`nxc-badge nxc-tabular-nums ${
                          product.stock_quantity === 0
                            ? 'nxc-badge-danger'
                            : product.stock_quantity <= 5
                              ? 'nxc-badge-warning'
                              : 'nxc-badge-neutral'
                        }`}
                      >
                        {product.stock_quantity}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`nxc-badge ${
                          product.is_active ? 'nxc-badge-success' : 'nxc-badge-neutral'
                        }`}
                      >
                        {product.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="text-end text-nowrap">
                      <div className="d-inline-flex gap-1">
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-secondary"
                          onClick={() => handleToggleActive(product)}
                          disabled={togglingId === product.id}
                        >
                          {togglingId === product.id
                            ? 'Updating...'
                            : product.is_active
                              ? 'Deactivate'
                              : 'Activate'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1"
                          onClick={() => openEditModal(product)}
                          disabled={loadingEditId === product.id}
                        >
                          <EditIcon size={13} />
                          <span>{loadingEditId === product.id ? 'Loading...' : 'Edit'}</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-danger d-inline-flex align-items-center gap-1"
                          onClick={() => {
                            setActionError('');
                            setActionSuccess('');
                            setConfirmDeleteProduct(product);
                          }}
                        >
                          <TrashIcon size={13} />
                          <span>Delete</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {isModalOpen && (
        <ProductFormModal
          product={editingProduct}
          categories={categories}
          isSubmitting={isSubmittingModal}
          serverError={modalError}
          onSave={handleSaveProduct}
          onClose={closeModal}
        />
      )}
    </div>
  );
}

export default AdminProductsPage;
