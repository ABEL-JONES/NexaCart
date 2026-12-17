import { useCallback, useEffect, useState } from 'react';
import CategoryFormModal from '../../components/admin/CategoryFormModal';
import { EditIcon, TrashIcon } from '../../components/common/Icons';
import PageHeader from '../../components/common/PageHeader';
import ProductImage from '../../components/common/ProductImage';
import { SkeletonText } from '../../components/common/Skeletons';
import {
  createCategory,
  deleteCategory,
  getCategories,
  updateCategory,
} from '../../services/categoryService';

function AdminCategoriesPage() {
  const [categories, setCategories] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');
  const [actionError, setActionError] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [isSubmittingModal, setIsSubmittingModal] = useState(false);
  const [modalError, setModalError] = useState('');

  const [confirmDeleteCategory, setConfirmDeleteCategory] = useState(null);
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
    setIsLoading(true);
    setErrorMessage('');
    try {
      const params = {};
      if (debouncedSearch) params.search = debouncedSearch;
      if (statusFilter !== '') params.is_active = statusFilter;
      const list = await getCategories(params);
      setCategories(list);
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to load categories.');
    } finally {
      setIsLoading(false);
    }
  }, [debouncedSearch, statusFilter]);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  function openCreateModal() {
    setEditingCategory(null);
    setModalError('');
    setIsModalOpen(true);
  }

  function openEditModal(category) {
    setEditingCategory(category);
    setModalError('');
    setIsModalOpen(true);
  }

  function closeModal() {
    if (isSubmittingModal) return;
    setIsModalOpen(false);
    setEditingCategory(null);
    setModalError('');
  }

  async function handleSaveCategory(payload) {
    setIsSubmittingModal(true);
    setModalError('');
    setActionSuccess('');
    setActionError('');

    try {
      if (editingCategory) {
        await updateCategory(editingCategory.id, payload);
        setActionSuccess(`Category "${payload.name}" updated successfully.`);
      } else {
        await createCategory(payload);
        setActionSuccess(`Category "${payload.name}" created successfully.`);
      }
      setIsModalOpen(false);
      setEditingCategory(null);
      await loadCategories();
    } catch (err) {
      setModalError(err?.message || 'Unable to save category.');
    } finally {
      setIsSubmittingModal(false);
    }
  }

  async function handleToggleActive(category) {
    if (togglingId === category.id) return;
    setTogglingId(category.id);
    setActionError('');
    setActionSuccess('');

    try {
      const updated = await updateCategory(category.id, {
        is_active: !category.is_active,
      });
      setActionSuccess(
        `Category "${updated.name}" is now ${updated.is_active ? 'active' : 'inactive'}.`
      );
      await loadCategories();
    } catch (err) {
      setActionError(err?.message || 'Unable to update category status.');
    } finally {
      setTogglingId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDeleteCategory || isDeletingId) return;
    setIsDeletingId(confirmDeleteCategory.id);
    setActionError('');
    setActionSuccess('');

    try {
      await deleteCategory(confirmDeleteCategory.id);
      setActionSuccess(
        `Category "${confirmDeleteCategory.name}" deleted successfully.`
      );
      setConfirmDeleteCategory(null);
      await loadCategories();
    } catch (err) {
      setActionError(err?.message || 'Unable to delete category.');
      setConfirmDeleteCategory(null);
    } finally {
      setIsDeletingId(null);
    }
  }

  function handleClearFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('');
  }

  const hasActiveFilters = Boolean(searchInput.trim() || debouncedSearch || statusFilter !== '');

  return (
    <div>
      <PageHeader
        eyebrow="Catalog Taxonomy"
        title="Category Management"
        subtitle="Organize catalog categories, upload category imagery, and manage category visibility."
        breadcrumbs={[
          { label: 'Admin Portal', to: '/admin' },
          { label: 'Categories' },
        ]}
        actions={
          <button
            type="button"
            className="nxc-btn nxc-btn-primary py-2 px-3"
            onClick={openCreateModal}
          >
            + Add Category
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

      {confirmDeleteCategory && (
        <div className="nexacart-card p-3 p-md-4 border-danger mb-4 shadow-sm" role="alertdialog" aria-labelledby="delete-category-title">
          <h2 id="delete-category-title" className="h6 fw-bold text-danger mb-2">
            Confirm Category Deletion: {confirmDeleteCategory.name}
          </h2>
          {confirmDeleteCategory.product_count > 0 ? (
            <p className="small text-muted mb-3">
              Warning: <strong>{confirmDeleteCategory.product_count}</strong> product(s)
              currently belong to this category. Deleting it will be blocked unless products
              are reassigned or removed first.
            </p>
          ) : (
            <p className="small text-muted mb-3">
              Are you sure you want to permanently delete this empty category?
            </p>
          )}
          <div className="d-flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={handleConfirmDelete}
              disabled={isDeletingId === confirmDeleteCategory.id}
            >
              {isDeletingId === confirmDeleteCategory.id
                ? 'Deleting...'
                : 'Confirm Delete'}
            </button>
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm"
              onClick={() => setConfirmDeleteCategory(null)}
              disabled={isDeletingId === confirmDeleteCategory.id}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="nxc-filter-toolbar p-3 p-md-4 mb-4">
        <div className="row g-3 align-items-end">
          <div className="col-12 col-md-5">
            <label htmlFor="admin-category-search" className="form-label fw-semibold small">
              Search Categories
            </label>
            <input
              id="admin-category-search"
              type="search"
              className="form-control nxc-input"
              placeholder="Search by category name or description..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>

          <div className="col-12 col-sm-6 col-md-3">
            <label htmlFor="admin-category-status" className="form-label fw-semibold small">
              Status
            </label>
            <select
              id="admin-category-status"
              className="form-select nxc-input"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All Statuses</option>
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </select>
          </div>

          <div className="col-12 col-sm-6 col-md-4 d-flex flex-wrap gap-2 justify-content-md-end">
            <button
              type="button"
              className="btn btn-outline-secondary"
              onClick={handleClearFilters}
              disabled={!hasActiveFilters}
            >
              Clear Filters
            </button>
          </div>
        </div>
      </div>

      {/* Category Table */}
      {isLoading ? (
        <div className="nxc-card p-4" role="status" aria-live="polite">
          <span className="visually-hidden">Loading categories...</span>
          <SkeletonText lines={4} />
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
            onClick={loadCategories}
          >
            Retry
          </button>
        </div>
      ) : categories.length === 0 ? (
        <div className="nxc-card p-5 text-center">
          <h2 className="h5 nxc-heading mb-2">No Categories Found</h2>
          <p className="text-muted mb-3">
            {hasActiveFilters
              ? 'No categories match your current search or filter.'
              : 'Create your first category to start organizing products.'}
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
              + Add Category
            </button>
          )}
        </div>
      ) : (
        <div className="nxc-card overflow-hidden">
          <div className="table-responsive">
            <table className="table nxc-table table-hover align-middle mb-0">
              <thead>
                <tr>
                  <th scope="col">Category</th>
                  <th scope="col">Description</th>
                  <th scope="col">Products</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="text-end">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {categories.map((cat) => (
                  <tr key={cat.id}>
                    <td>
                      <div className="d-flex align-items-center gap-3">
                        <ProductImage
                          src={cat.image}
                          alt={cat.name}
                          fallbackLabel={cat.name}
                          size="thumb-sm"
                          className="rounded border"
                        />
                        <div className="min-w-0">
                          <div className="fw-semibold text-dark">{cat.name}</div>
                          <div className="nxc-caption">{cat.slug}</div>
                        </div>
                      </div>
                    </td>
                    <td className="small text-muted" style={{ maxWidth: '280px' }}>
                      {cat.description || '—'}
                    </td>
                    <td>
                      <span className="nxc-badge nxc-badge-neutral nxc-tabular-nums">
                        {cat.product_count ?? 0}{' '}
                        {(cat.product_count ?? 0) === 1 ? 'product' : 'products'}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`nxc-badge ${
                          cat.is_active ? 'nxc-badge-success' : 'nxc-badge-neutral'
                        }`}
                      >
                        {cat.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="text-end text-nowrap">
                      <div className="d-inline-flex gap-1">
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-secondary"
                          onClick={() => handleToggleActive(cat)}
                          disabled={togglingId === cat.id}
                        >
                          {togglingId === cat.id
                            ? 'Updating...'
                            : cat.is_active
                              ? 'Deactivate'
                              : 'Activate'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1"
                          onClick={() => openEditModal(cat)}
                        >
                          <EditIcon size={13} />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-danger d-inline-flex align-items-center gap-1"
                          onClick={() => {
                            setActionError('');
                            setActionSuccess('');
                            setConfirmDeleteCategory(cat);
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
        <CategoryFormModal
          category={editingCategory}
          isSubmitting={isSubmittingModal}
          serverError={modalError}
          onSave={handleSaveCategory}
          onClose={closeModal}
        />
      )}
    </div>
  );
}

export default AdminCategoriesPage;
