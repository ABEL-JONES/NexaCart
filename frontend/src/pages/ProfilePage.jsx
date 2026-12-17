import { useCallback, useEffect, useState } from 'react';
import { PackageIcon } from '../components/common/Icons';
import PageHeader from '../components/common/PageHeader';
import { SkeletonText } from '../components/common/Skeletons';
import { useAuth } from '../hooks/useAuth';
import {
  createAddress,
  deleteAddress,
  getAddresses,
  updateAddress,
} from '../services/addressService';

const EMPTY_ADDRESS_FORM = {
  full_name: '',
  phone_number: '',
  address_line_1: '',
  address_line_2: '',
  city: '',
  state: '',
  postal_code: '',
  country: 'India',
  is_default: false,
};

function ProfilePage() {
  const { user, isAdmin } = useAuth();

  const [addresses, setAddresses] = useState([]);
  const [isLoadingAddresses, setIsLoadingAddresses] = useState(true);
  const [addressError, setAddressError] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [formData, setFormData] = useState(EMPTY_ADDRESS_FORM);
  const [formErrors, setFormErrors] = useState({});
  const [formSubmitError, setFormSubmitError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [busyAddressId, setBusyAddressId] = useState(null);

  const loadAddresses = useCallback(async () => {
    setIsLoadingAddresses(true);
    setAddressError('');
    try {
      const list = await getAddresses();
      setAddresses(list);
    } catch (err) {
      setAddressError(err?.message || 'Unable to load saved addresses.');
    } finally {
      setIsLoadingAddresses(false);
    }
  }, []);

  useEffect(() => {
    loadAddresses();
  }, [loadAddresses]);

  function openNewForm() {
    setEditingId(null);
    setFormData(EMPTY_ADDRESS_FORM);
    setFormErrors({});
    setFormSubmitError('');
    setShowForm(true);
  }

  function openEditForm(addr) {
    setEditingId(addr.id);
    setFormData({
      full_name: addr.full_name || '',
      phone_number: addr.phone_number || '',
      address_line_1: addr.address_line_1 || '',
      address_line_2: addr.address_line_2 || '',
      city: addr.city || '',
      state: addr.state || '',
      postal_code: addr.postal_code || '',
      country: addr.country || 'India',
      is_default: Boolean(addr.is_default),
    });
    setFormErrors({});
    setFormSubmitError('');
    setShowForm(true);
  }

  function handleChange(event) {
    const { name, value, type, checked } = event.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
    if (formErrors[name]) {
      setFormErrors((prev) => ({ ...prev, [name]: '' }));
    }
    if (formSubmitError) setFormSubmitError('');
  }

  function validateForm() {
    const errors = {};
    if (!formData.full_name.trim()) errors.full_name = 'Full name is required.';
    if (!formData.phone_number.trim()) errors.phone_number = 'Phone number is required.';
    if (!formData.address_line_1.trim()) errors.address_line_1 = 'Address line 1 is required.';
    if (!formData.city.trim()) errors.city = 'City is required.';
    if (!formData.state.trim()) errors.state = 'State is required.';
    if (!formData.postal_code.trim()) errors.postal_code = 'Postal code is required.';
    if (!formData.country.trim()) errors.country = 'Country is required.';
    return errors;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormSubmitError('');
    const clientErrors = validateForm();
    if (Object.keys(clientErrors).length > 0) {
      setFormErrors(clientErrors);
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        full_name: formData.full_name.trim(),
        phone_number: formData.phone_number.trim(),
        address_line_1: formData.address_line_1.trim(),
        address_line_2: formData.address_line_2.trim(),
        city: formData.city.trim(),
        state: formData.state.trim(),
        postal_code: formData.postal_code.trim(),
        country: formData.country.trim(),
        is_default: formData.is_default,
      };
      if (editingId) {
        await updateAddress(editingId, payload);
      } else {
        await createAddress(payload);
      }
      setShowForm(false);
      setEditingId(null);
      setFormData(EMPTY_ADDRESS_FORM);
      await loadAddresses();
    } catch (err) {
      setFormSubmitError(err?.message || 'Unable to save address.');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleSetDefault(addressId) {
    setBusyAddressId(addressId);
    setAddressError('');
    try {
      await updateAddress(addressId, { is_default: true });
      await loadAddresses();
    } catch (err) {
      setAddressError(err?.message || 'Unable to update default address.');
    } finally {
      setBusyAddressId(null);
    }
  }

  async function handleDelete(addressId) {
    setBusyAddressId(addressId);
    setAddressError('');
    try {
      await deleteAddress(addressId);
      await loadAddresses();
    } catch (err) {
      setAddressError(err?.message || 'Unable to delete address.');
    } finally {
      setBusyAddressId(null);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Account Settings"
        title="My Account"
        subtitle="View your account details and manage saved delivery addresses."
        badge={isAdmin ? 'Administrator' : 'Customer'}
      />

      <div className="row g-4 align-items-start">
        {/* Account Summary */}
        <div className="col-12 col-lg-4">
          <div className="nxc-card p-4">
            <h2 className="h5 nxc-heading mb-3">Account Information</h2>
            <dl className="mb-0 d-flex flex-column gap-3 small">
              <div>
                <dt className="nxc-caption mb-1">Username</dt>
                <dd className="fw-semibold text-dark mb-0">{user?.username || '-'}</dd>
              </div>
              <div>
                <dt className="nxc-caption mb-1">Full Name</dt>
                <dd className="text-dark mb-0">
                  {[user?.first_name, user?.last_name].filter(Boolean).join(' ') || '-'}
                </dd>
              </div>
              <div>
                <dt className="nxc-caption mb-1">Email</dt>
                <dd className="text-dark mb-0">{user?.email || '-'}</dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Saved Delivery Addresses */}
        <div className="col-12 col-lg-8">
          <div className="nxc-card p-4">
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
              <h2 className="h5 nxc-heading mb-0">Saved Delivery Addresses</h2>
              {!showForm && (
                <button
                  type="button"
                  className="nxc-btn nxc-btn-primary btn-sm"
                  style={{ minHeight: '2.125rem' }}
                  onClick={openNewForm}
                >
                  Add Address
                </button>
              )}
            </div>

            {addressError && (
              <div className="alert alert-danger py-2 px-3 small" role="alert">
                {addressError}
              </div>
            )}

            {showForm && (
              <form
                onSubmit={handleSubmit}
                className="nxc-modal-section mb-4"
                noValidate
              >
                <h3 className="h6 nxc-heading mb-3">
                  {editingId ? 'Edit Address' : 'Add New Address'}
                </h3>

                {formSubmitError && (
                  <div className="alert alert-danger py-2 px-3 small" role="alert">
                    {formSubmitError}
                  </div>
                )}

                <div className="row g-3">
                  <div className="col-12 col-sm-6">
                    <label htmlFor="addr-full-name" className="form-label small">
                      Full Name
                    </label>
                    <input
                      id="addr-full-name"
                      name="full_name"
                      type="text"
                      className={`form-control form-control-sm ${
                        formErrors.full_name ? 'is-invalid' : ''
                      }`}
                      value={formData.full_name}
                      onChange={handleChange}
                      disabled={isSaving}
                    />
                    {formErrors.full_name && (
                      <div className="invalid-feedback">{formErrors.full_name}</div>
                    )}
                  </div>

                  <div className="col-12 col-sm-6">
                    <label htmlFor="addr-phone" className="form-label small">
                      Phone Number
                    </label>
                    <input
                      id="addr-phone"
                      name="phone_number"
                      type="text"
                      className={`form-control form-control-sm ${
                        formErrors.phone_number ? 'is-invalid' : ''
                      }`}
                      value={formData.phone_number}
                      onChange={handleChange}
                      disabled={isSaving}
                    />
                    {formErrors.phone_number && (
                      <div className="invalid-feedback">{formErrors.phone_number}</div>
                    )}
                  </div>

                  <div className="col-12">
                    <label htmlFor="addr-line1" className="form-label small">
                      Address Line 1
                    </label>
                    <input
                      id="addr-line1"
                      name="address_line_1"
                      type="text"
                      className={`form-control form-control-sm ${
                        formErrors.address_line_1 ? 'is-invalid' : ''
                      }`}
                      value={formData.address_line_1}
                      onChange={handleChange}
                      disabled={isSaving}
                    />
                    {formErrors.address_line_1 && (
                      <div className="invalid-feedback">{formErrors.address_line_1}</div>
                    )}
                  </div>

                  <div className="col-12">
                    <label htmlFor="addr-line2" className="form-label small">
                      Address Line 2 (Optional)
                    </label>
                    <input
                      id="addr-line2"
                      name="address_line_2"
                      type="text"
                      className="form-control form-control-sm"
                      value={formData.address_line_2}
                      onChange={handleChange}
                      disabled={isSaving}
                    />
                  </div>

                  <div className="col-12 col-sm-6">
                    <label htmlFor="addr-city" className="form-label small">
                      City
                    </label>
                    <input
                      id="addr-city"
                      name="city"
                      type="text"
                      className={`form-control form-control-sm ${
                        formErrors.city ? 'is-invalid' : ''
                      }`}
                      value={formData.city}
                      onChange={handleChange}
                      disabled={isSaving}
                    />
                    {formErrors.city && (
                      <div className="invalid-feedback">{formErrors.city}</div>
                    )}
                  </div>

                  <div className="col-12 col-sm-6">
                    <label htmlFor="addr-state" className="form-label small">
                      State
                    </label>
                    <input
                      id="addr-state"
                      name="state"
                      type="text"
                      className={`form-control form-control-sm ${
                        formErrors.state ? 'is-invalid' : ''
                      }`}
                      value={formData.state}
                      onChange={handleChange}
                      disabled={isSaving}
                    />
                    {formErrors.state && (
                      <div className="invalid-feedback">{formErrors.state}</div>
                    )}
                  </div>

                  <div className="col-12 col-sm-6">
                    <label htmlFor="addr-postal" className="form-label small">
                      Postal Code
                    </label>
                    <input
                      id="addr-postal"
                      name="postal_code"
                      type="text"
                      className={`form-control form-control-sm ${
                        formErrors.postal_code ? 'is-invalid' : ''
                      }`}
                      value={formData.postal_code}
                      onChange={handleChange}
                      disabled={isSaving}
                    />
                    {formErrors.postal_code && (
                      <div className="invalid-feedback">{formErrors.postal_code}</div>
                    )}
                  </div>

                  <div className="col-12 col-sm-6">
                    <label htmlFor="addr-country" className="form-label small">
                      Country
                    </label>
                    <input
                      id="addr-country"
                      name="country"
                      type="text"
                      className={`form-control form-control-sm ${
                        formErrors.country ? 'is-invalid' : ''
                      }`}
                      value={formData.country}
                      onChange={handleChange}
                      disabled={isSaving}
                    />
                    {formErrors.country && (
                      <div className="invalid-feedback">{formErrors.country}</div>
                    )}
                  </div>

                  <div className="col-12">
                    <div className="form-check">
                      <input
                        id="addr-default"
                        name="is_default"
                        type="checkbox"
                        className="form-check-input"
                        checked={formData.is_default}
                        onChange={handleChange}
                        disabled={isSaving}
                      />
                      <label htmlFor="addr-default" className="form-check-label small">
                        Set as default delivery address
                      </label>
                    </div>
                  </div>
                </div>

                <div className="d-flex gap-2 mt-3">
                  <button
                    type="submit"
                    className="nxc-btn nxc-btn-primary btn-sm"
                    style={{ minHeight: '2.125rem' }}
                    disabled={isSaving}
                  >
                    {isSaving
                      ? 'Saving...'
                      : editingId
                      ? 'Update Address'
                      : 'Save Address'}
                  </button>
                  <button
                    type="button"
                    className="nxc-btn nxc-btn-secondary btn-sm"
                    style={{ minHeight: '2.125rem' }}
                    onClick={() => {
                      setShowForm(false);
                      setEditingId(null);
                    }}
                    disabled={isSaving}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {isLoadingAddresses ? (
              <div className="py-2" role="status" aria-live="polite">
                <span className="visually-hidden">Loading saved addresses...</span>
                <SkeletonText lines={4} />
              </div>
            ) : addresses.length === 0 ? (
              <div className="border rounded-3 p-4 text-center text-muted small">
                <PackageIcon size={24} className="mb-2 text-muted" />
                <div>You have no saved delivery addresses yet.</div>
              </div>
            ) : (
              <div className="d-flex flex-column gap-3">
                {addresses.map((addr) => {
                  const isBusy = busyAddressId === addr.id;
                  return (
                    <div key={addr.id} className="border rounded-3 p-3">
                      <div className="d-flex flex-wrap justify-content-between align-items-start gap-2">
                        <div>
                          <div className="d-flex align-items-center gap-2 mb-1">
                            <span className="fw-semibold text-dark">{addr.full_name}</span>
                            {addr.is_default && (
                              <span className="nxc-badge nxc-badge-primary">Default</span>
                            )}
                          </div>
                          <div className="small text-muted">
                            {addr.address_line_1}
                            {addr.address_line_2 ? `, ${addr.address_line_2}` : ''}
                          </div>
                          <div className="small text-muted">
                            {addr.city}, {addr.state} {addr.postal_code}, {addr.country}
                          </div>
                          <div className="small text-muted mt-1">
                            Phone: <span className="nxc-tabular-nums">{addr.phone_number}</span>
                          </div>
                        </div>

                        <div className="d-flex flex-wrap gap-2">
                          {!addr.is_default && (
                            <button
                              type="button"
                              className="btn btn-outline-primary btn-sm"
                              onClick={() => handleSetDefault(addr.id)}
                              disabled={isBusy}
                            >
                              Set Default
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-outline-secondary btn-sm"
                            onClick={() => openEditForm(addr)}
                            disabled={isBusy}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline-danger btn-sm"
                            onClick={() => handleDelete(addr.id)}
                            disabled={isBusy}
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default ProfilePage;
