import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CheckIcon,
  PackageIcon,
  WarningIcon,
} from '../components/common/Icons';
import PageHeader from '../components/common/PageHeader';
import ProductImage from '../components/common/ProductImage';
import { SkeletonBlock, SkeletonText } from '../components/common/Skeletons';
import { useCart } from '../hooks/useCart';
import { getAddresses } from '../services/addressService';
import { placeOrder } from '../services/orderService';
import { formatPrice } from '../utils/formatters';

function createIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `nxc-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const INITIAL_INLINE_ADDRESS = {
  full_name: '',
  phone_number: '',
  address_line_1: '',
  address_line_2: '',
  city: '',
  state: '',
  postal_code: '',
  country: 'India',
};

function CheckoutPage() {
  const navigate = useNavigate();
  const { items, totalItems, subtotal, total, isLoading: isCartLoading, refreshCart } =
    useCart();

  const [addresses, setAddresses] = useState([]);
  const [isLoadingAddresses, setIsLoadingAddresses] = useState(true);
  const [addressLoadError, setAddressLoadError] = useState('');

  const [addressMode, setAddressMode] = useState('new'); // 'saved' | 'new'
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [inlineAddress, setInlineAddress] = useState(INITIAL_INLINE_ADDRESS);
  const [inlineErrors, setInlineErrors] = useState({});
  const [saveAddress, setSaveAddress] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState('COD');
  const [notes, setNotes] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const submittingRef = useRef(false);
  const idempotencyKeyRef = useRef(createIdempotencyKey());

  useEffect(() => {
    let isMounted = true;
    setIsLoadingAddresses(true);
    setAddressLoadError('');

    getAddresses()
      .then((list) => {
        if (!isMounted) return;
        setAddresses(list);
        if (list.length > 0) {
          const defaultAddr = list.find((a) => a.is_default) || list[0];
          setAddressMode('saved');
          setSelectedAddressId(String(defaultAddr.id));
        } else {
          setAddressMode('new');
          setSelectedAddressId('');
        }
      })
      .catch((err) => {
        if (!isMounted) return;
        setAddressLoadError(err?.message || 'Unable to load saved addresses.');
        setAddressMode('new');
      })
      .finally(() => {
        if (isMounted) setIsLoadingAddresses(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const hasUnavailableItems = items.some((item) => !item.is_available);

  function handleInlineChange(event) {
    const { name, value } = event.target;
    setInlineAddress((prev) => ({ ...prev, [name]: value }));
    if (inlineErrors[name]) {
      setInlineErrors((prev) => ({ ...prev, [name]: '' }));
    }
    if (submitError) setSubmitError('');
  }

  function validateInlineAddress() {
    const errors = {};
    if (!inlineAddress.full_name.trim()) errors.full_name = 'Full name is required.';
    if (!inlineAddress.phone_number.trim())
      errors.phone_number = 'Phone number is required.';
    if (!inlineAddress.address_line_1.trim())
      errors.address_line_1 = 'Address line 1 is required.';
    if (!inlineAddress.city.trim()) errors.city = 'City is required.';
    if (!inlineAddress.state.trim()) errors.state = 'State is required.';
    if (!inlineAddress.postal_code.trim())
      errors.postal_code = 'Postal code is required.';
    if (!inlineAddress.country.trim()) errors.country = 'Country is required.';
    return errors;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submittingRef.current) return;
    if (items.length === 0 || hasUnavailableItems) return;

    setSubmitError('');
    setInlineErrors({});

    let payload;
    if (addressMode === 'saved' && selectedAddressId) {
      payload = {
        address_id: Number(selectedAddressId),
        payment_method: paymentMethod,
        notes: notes.trim(),
        idempotency_key: idempotencyKeyRef.current,
      };
    } else {
      const errors = validateInlineAddress();
      if (Object.keys(errors).length > 0) {
        setInlineErrors(errors);
        return;
      }
      payload = {
        shipping_address: {
          full_name: inlineAddress.full_name.trim(),
          phone_number: inlineAddress.phone_number.trim(),
          address_line_1: inlineAddress.address_line_1.trim(),
          address_line_2: inlineAddress.address_line_2.trim(),
          city: inlineAddress.city.trim(),
          state: inlineAddress.state.trim(),
          postal_code: inlineAddress.postal_code.trim(),
          country: inlineAddress.country.trim(),
        },
        save_address: saveAddress,
        payment_method: paymentMethod,
        notes: notes.trim(),
        idempotency_key: idempotencyKeyRef.current,
      };
    }

    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const createdOrder = await placeOrder(payload);
      // Sync CartContext ONLY after backend confirms order creation and cleared cart.
      await refreshCart().catch(() => {});
      navigate(`/orders/${createdOrder.id}/confirmation`, {
        replace: true,
        state: { order: createdOrder },
      });
    } catch (err) {
      setSubmitError(
        err?.message || 'Unable to place your order. Please review your details.'
      );
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  if (isCartLoading && items.length === 0) {
    return (
      <div className="nxc-card p-4" role="status" aria-live="polite">
        <span className="visually-hidden">Preparing checkout...</span>
        <div className="row g-4">
          <div className="col-12 col-lg-8">
            <SkeletonBlock width="100%" height="260px" rounded />
          </div>
          <div className="col-12 col-lg-4">
            <SkeletonText lines={5} />
          </div>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="nxc-card p-5 text-center">
        <div className="d-inline-flex align-items-center justify-content-center rounded-circle p-3 mb-3 bg-light text-muted">
          <PackageIcon size={32} />
        </div>
        <h1 className="h4 nxc-heading mb-2">Your Cart Is Empty</h1>
        <p className="text-muted mb-4">
          Add products to your shopping cart before proceeding to checkout.
        </p>
        <div className="d-flex justify-content-center gap-2">
          <Link to="/products" className="nxc-btn nxc-btn-primary">
            Browse Products
          </Link>
          <Link to="/cart" className="nxc-btn nxc-btn-secondary">
            View Cart
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow="Secure Order Placement"
        title="Checkout"
        subtitle="Confirm your delivery address, review ordered items, and complete your order."
        badge={`${totalItems} ${totalItems === 1 ? 'item' : 'items'}`}
      />

      {/* Three-Step Checkout Progress Indicator */}
      <ol
        className="list-unstyled nxc-checkout-steps mb-4"
        aria-label="Checkout progress"
      >
        <li>
          <Link
            to="/cart"
            className="nxc-step-item is-done text-decoration-none"
          >
            <span className="nxc-step-num" aria-hidden="true">
              <CheckIcon size={13} />
            </span>
            <span>1. Cart</span>
          </Link>
        </li>
        <li aria-current="step">
          <div className="nxc-step-item is-active">
            <span className="nxc-step-num">2</span>
            <span>2. Delivery &amp; Payment</span>
          </div>
        </li>
        <li>
          <div className="nxc-step-item">
            <span className="nxc-step-num">3</span>
            <span>3. Confirmation</span>
          </div>
        </li>
      </ol>

      {hasUnavailableItems && (
        <div
          className="alert alert-warning d-flex flex-wrap justify-content-between align-items-center gap-2 mb-4"
          role="alert"
        >
          <span className="d-inline-flex align-items-center gap-2">
            <WarningIcon size={18} />
            <span>
              Your cart contains unavailable or over-stock items. Please resolve them in
              your cart before placing an order.
            </span>
          </span>
          <Link to="/cart" className="btn btn-warning btn-sm">
            Return to Cart
          </Link>
        </div>
      )}

      {submitError && (
        <div className="alert alert-danger mb-4" role="alert">
          {submitError}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate>
        <div className="row g-4 align-items-start">
          {/* Delivery Address & Payment Method */}
          <div className="col-12 col-lg-8 d-flex flex-column gap-4">
            <div className="nxc-card p-4">
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                <h2 className="h5 nxc-heading mb-0">Delivery Address</h2>
                <Link to="/profile" className="small fw-semibold text-decoration-none">
                  Manage Saved Addresses
                </Link>
              </div>

              {addressLoadError && (
                <div className="alert alert-warning py-2 px-3 small" role="status">
                  {addressLoadError}
                </div>
              )}

              {isLoadingAddresses ? (
                <SkeletonText lines={3} />
              ) : (
                <>
                  {addresses.length > 0 && (
                    <div className="d-flex flex-column gap-2 mb-3">
                      {addresses.map((addr) => {
                        const isSelected =
                          addressMode === 'saved' &&
                          String(selectedAddressId) === String(addr.id);

                        return (
                          <label
                            key={addr.id}
                            className={`nxc-select-card p-3 d-flex gap-3 align-items-start ${
                              isSelected ? 'is-selected' : ''
                            }`}
                          >
                            <input
                              type="radio"
                              name="addressSelection"
                              className="form-check-input mt-1"
                              checked={isSelected}
                              onChange={() => {
                                setAddressMode('saved');
                                setSelectedAddressId(String(addr.id));
                                setInlineErrors({});
                                if (submitError) setSubmitError('');
                              }}
                              disabled={isSubmitting}
                            />
                            <div>
                              <div className="d-flex align-items-center gap-2 mb-1">
                                <span className="fw-semibold text-dark">
                                  {addr.full_name}
                                </span>
                                {addr.is_default && (
                                  <span className="badge nxc-badge nxc-badge-primary">
                                    Default
                                  </span>
                                )}
                              </div>
                              <div className="small text-muted">
                                {addr.address_line_1}
                                {addr.address_line_2 ? `, ${addr.address_line_2}` : ''},{' '}
                                {addr.city}, {addr.state} {addr.postal_code}, {addr.country}
                              </div>
                              <div className="small text-muted mt-1">
                                Phone: <span className="nxc-tabular-nums">{addr.phone_number}</span>
                              </div>
                            </div>
                          </label>
                        );
                      })}

                      <label
                        className={`nxc-select-card p-3 d-flex gap-3 align-items-center ${
                          addressMode === 'new' ? 'is-selected' : ''
                        }`}
                      >
                        <input
                          type="radio"
                          name="addressSelection"
                          className="form-check-input mt-0"
                          checked={addressMode === 'new'}
                          onChange={() => {
                            setAddressMode('new');
                            if (submitError) setSubmitError('');
                          }}
                          disabled={isSubmitting}
                        />
                        <span className="fw-medium text-dark">
                          Enter a new delivery address
                        </span>
                      </label>
                    </div>
                  )}

                  {addressMode === 'new' && (
                    <div className="row g-3 mt-1 pt-2 border-top">
                      <div className="col-12 col-sm-6">
                        <label htmlFor="checkout-full-name" className="form-label small fw-semibold">
                          Full Name
                        </label>
                        <input
                          id="checkout-full-name"
                          name="full_name"
                          type="text"
                          className={`form-control nxc-input ${
                            inlineErrors.full_name ? 'is-invalid' : ''
                          }`}
                          value={inlineAddress.full_name}
                          onChange={handleInlineChange}
                          disabled={isSubmitting}
                        />
                        {inlineErrors.full_name && (
                          <div className="invalid-feedback">{inlineErrors.full_name}</div>
                        )}
                      </div>

                      <div className="col-12 col-sm-6">
                        <label htmlFor="checkout-phone" className="form-label small fw-semibold">
                          Phone Number
                        </label>
                        <input
                          id="checkout-phone"
                          name="phone_number"
                          type="text"
                          className={`form-control nxc-input ${
                            inlineErrors.phone_number ? 'is-invalid' : ''
                          }`}
                          value={inlineAddress.phone_number}
                          onChange={handleInlineChange}
                          disabled={isSubmitting}
                        />
                        {inlineErrors.phone_number && (
                          <div className="invalid-feedback">
                            {inlineErrors.phone_number}
                          </div>
                        )}
                      </div>

                      <div className="col-12">
                        <label htmlFor="checkout-line1" className="form-label small fw-semibold">
                          Address Line 1
                        </label>
                        <input
                          id="checkout-line1"
                          name="address_line_1"
                          type="text"
                          className={`form-control nxc-input ${
                            inlineErrors.address_line_1 ? 'is-invalid' : ''
                          }`}
                          value={inlineAddress.address_line_1}
                          onChange={handleInlineChange}
                          disabled={isSubmitting}
                        />
                        {inlineErrors.address_line_1 && (
                          <div className="invalid-feedback">
                            {inlineErrors.address_line_1}
                          </div>
                        )}
                      </div>

                      <div className="col-12">
                        <label htmlFor="checkout-line2" className="form-label small fw-semibold">
                          Address Line 2 (Optional)
                        </label>
                        <input
                          id="checkout-line2"
                          name="address_line_2"
                          type="text"
                          className="form-control nxc-input"
                          value={inlineAddress.address_line_2}
                          onChange={handleInlineChange}
                          disabled={isSubmitting}
                        />
                      </div>

                      <div className="col-12 col-sm-6">
                        <label htmlFor="checkout-city" className="form-label small fw-semibold">
                          City
                        </label>
                        <input
                          id="checkout-city"
                          name="city"
                          type="text"
                          className={`form-control nxc-input ${
                            inlineErrors.city ? 'is-invalid' : ''
                          }`}
                          value={inlineAddress.city}
                          onChange={handleInlineChange}
                          disabled={isSubmitting}
                        />
                        {inlineErrors.city && (
                          <div className="invalid-feedback">{inlineErrors.city}</div>
                        )}
                      </div>

                      <div className="col-12 col-sm-6">
                        <label htmlFor="checkout-state" className="form-label small fw-semibold">
                          State
                        </label>
                        <input
                          id="checkout-state"
                          name="state"
                          type="text"
                          className={`form-control nxc-input ${
                            inlineErrors.state ? 'is-invalid' : ''
                          }`}
                          value={inlineAddress.state}
                          onChange={handleInlineChange}
                          disabled={isSubmitting}
                        />
                        {inlineErrors.state && (
                          <div className="invalid-feedback">{inlineErrors.state}</div>
                        )}
                      </div>

                      <div className="col-12 col-sm-6">
                        <label htmlFor="checkout-postal" className="form-label small fw-semibold">
                          Postal Code
                        </label>
                        <input
                          id="checkout-postal"
                          name="postal_code"
                          type="text"
                          className={`form-control nxc-input ${
                            inlineErrors.postal_code ? 'is-invalid' : ''
                          }`}
                          value={inlineAddress.postal_code}
                          onChange={handleInlineChange}
                          disabled={isSubmitting}
                        />
                        {inlineErrors.postal_code && (
                          <div className="invalid-feedback">
                            {inlineErrors.postal_code}
                          </div>
                        )}
                      </div>

                      <div className="col-12 col-sm-6">
                        <label htmlFor="checkout-country" className="form-label small fw-semibold">
                          Country
                        </label>
                        <input
                          id="checkout-country"
                          name="country"
                          type="text"
                          className={`form-control nxc-input ${
                            inlineErrors.country ? 'is-invalid' : ''
                          }`}
                          value={inlineAddress.country}
                          onChange={handleInlineChange}
                          disabled={isSubmitting}
                        />
                        {inlineErrors.country && (
                          <div className="invalid-feedback">{inlineErrors.country}</div>
                        )}
                      </div>

                      <div className="col-12">
                        <div className="form-check">
                          <input
                            id="checkout-save-address"
                            type="checkbox"
                            className="form-check-input"
                            checked={saveAddress}
                            onChange={(e) => setSaveAddress(e.target.checked)}
                            disabled={isSubmitting}
                          />
                          <label
                            htmlFor="checkout-save-address"
                            className="form-check-label small"
                          >
                            Save this address to my account for future orders
                          </label>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Payment Method & Notes */}
            <div className="nxc-card p-4">
              <h2 className="h5 nxc-heading mb-3">Payment Method</h2>
              <label
                htmlFor="payment-cod"
                className="nxc-select-card is-selected p-3 d-block mb-3"
              >
                <div className="d-flex justify-content-between align-items-center gap-2">
                  <div className="form-check mb-0">
                    <input
                      id="payment-cod"
                      name="paymentMethod"
                      type="radio"
                      className="form-check-input"
                      value="COD"
                      checked={paymentMethod === 'COD'}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      disabled={isSubmitting}
                    />
                    <span className="form-check-label fw-semibold text-dark">
                      Cash on Delivery (COD)
                    </span>
                  </div>
                  <span className="nxc-badge nxc-badge-success">Pay on Delivery</span>
                </div>
                <div className="small text-muted mt-1 ps-4">
                  Pay directly when your order arrives at your delivery address.
                </div>
              </label>

              <div>
                <label htmlFor="checkout-notes" className="form-label small fw-semibold">
                  Order Notes (Optional)
                </label>
                <textarea
                  id="checkout-notes"
                  rows={2}
                  className="form-control"
                  placeholder="Add delivery instructions or landmark details if needed..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  disabled={isSubmitting}
                />
              </div>
            </div>
          </div>

          {/* Sticky Order Review & Place Order */}
          <div className="col-12 col-lg-4">
            <div className="nxc-card p-4 nxc-sticky-summary">
              <h2 className="h5 nxc-heading mb-3">Order Review</h2>

              <ul className="list-group list-group-flush mb-3">
                {items.map((item) => (
                  <li
                    key={item.id}
                    className="list-group-item px-0 py-2 d-flex justify-content-between align-items-center gap-2 bg-transparent"
                  >
                    <div className="d-flex align-items-center gap-2 min-w-0">
                      <ProductImage
                        src={item.product.image}
                        alt={item.product.name}
                        fallbackLabel={item.product.brand || 'Item'}
                        size="thumb-sm"
                        className="rounded border"
                      />
                      <div className="small min-w-0">
                        <div className="fw-semibold text-dark text-truncate">
                          {item.product.name}
                        </div>
                        <div className="text-muted nxc-tabular-nums">
                          Qty: {item.quantity} &times; {formatPrice(item.unit_price)}
                        </div>
                        {!item.is_available && (
                          <div className="text-danger">{item.availability_message}</div>
                        )}
                      </div>
                    </div>
                    <span className="small fw-semibold text-nowrap nxc-tabular-nums">
                      {formatPrice(item.line_total)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="d-flex justify-content-between small text-muted mb-2">
                <span>Subtotal</span>
                <span className="nxc-tabular-nums">{formatPrice(subtotal)}</span>
              </div>
              <div className="d-flex justify-content-between small text-muted mb-2">
                <span>Shipping</span>
                <span className="nxc-tabular-nums">{formatPrice('0.00')}</span>
              </div>
              <div className="d-flex justify-content-between border-top pt-3 mt-2 mb-3">
                <span className="fw-bold fs-5 text-dark">Total</span>
                <span className="fw-bold fs-5 text-dark nxc-tabular-nums">
                  {formatPrice(total)}
                </span>
              </div>

              <div className="d-grid gap-2">
                <button
                  type="submit"
                  className="nxc-btn nxc-btn-primary py-2"
                  disabled={
                    isSubmitting ||
                    isLoadingAddresses ||
                    hasUnavailableItems ||
                    items.length === 0
                  }
                >
                  {isSubmitting ? (
                    <>
                      <span
                        className="spinner-border spinner-border-sm"
                        role="status"
                        aria-hidden="true"
                      />
                      <span>Placing Order...</span>
                    </>
                  ) : (
                    'Place Order'
                  )}
                </button>
                <Link to="/cart" className="nxc-btn nxc-btn-secondary py-2">
                  Back to Cart
                </Link>
              </div>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}

export default CheckoutPage;
