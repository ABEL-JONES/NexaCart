import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  CheckIcon,
  EyeIcon,
  EyeOffIcon,
  UserIcon,
} from '../components/common/Icons';
import { useAuth } from '../hooks/useAuth';

const INITIAL_FORM = {
  username: '',
  email: '',
  first_name: '',
  last_name: '',
  password: '',
  confirm_password: '',
};

function RegisterPage() {
  const appName = import.meta.env.VITE_APP_NAME || 'NexaCart';
  const navigate = useNavigate();
  const { isAuthenticated, register, isSubmitting } = useAuth();

  const [formData, setFormData] = useState(INITIAL_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  function handleChange(event) {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: '' }));
    }
    if (formError) {
      setFormError('');
    }
  }

  function validateForm() {
    const errors = {};
    const username = formData.username.trim();
    const email = formData.email.trim();
    const firstName = formData.first_name.trim();
    const lastName = formData.last_name.trim();

    if (!username) {
      errors.username = 'Username is required.';
    } else if (username.length > 150) {
      errors.username = 'Username must be 150 characters or fewer.';
    }

    if (!email) {
      errors.email = 'Email address is required.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.email = 'Enter a valid email address.';
    }

    if (!firstName) {
      errors.first_name = 'First name is required.';
    }

    if (!lastName) {
      errors.last_name = 'Last name is required.';
    }

    if (!formData.password) {
      errors.password = 'Password is required.';
    } else if (formData.password.length < 8) {
      errors.password = 'Password must be at least 8 characters long.';
    }

    if (!formData.confirm_password) {
      errors.confirm_password = 'Please confirm your password.';
    } else if (formData.password !== formData.confirm_password) {
      errors.confirm_password = 'Passwords do not match.';
    }

    return errors;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');

    const clientErrors = validateForm();
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      return;
    }

    try {
      await register(formData);
      navigate('/login', {
        replace: true,
        state: {
          successMessage: 'Account created successfully. Please sign in with your credentials.',
        },
      });
    } catch (err) {
      const serverData = err?.data;
      if (serverData && typeof serverData === 'object') {
        const mappedErrors = {};
        for (const key of [
          'username',
          'email',
          'first_name',
          'last_name',
          'password',
          'confirm_password',
        ]) {
          const val = serverData[key];
          if (Array.isArray(val) && val.length > 0) {
            mappedErrors[key] = val.join(' ');
          } else if (typeof val === 'string' && val.trim()) {
            mappedErrors[key] = val;
          }
        }
        setFieldErrors(mappedErrors);

        if (Array.isArray(serverData.non_field_errors) && serverData.non_field_errors.length > 0) {
          setFormError(serverData.non_field_errors.join(' '));
        } else if (typeof serverData.detail === 'string') {
          setFormError(serverData.detail);
        } else if (Object.keys(mappedErrors).length === 0) {
          setFormError(err?.message || 'Registration failed. Please check your inputs.');
        }
      } else {
        setFormError(err?.message || 'Registration failed. Please try again.');
      }
    }
  }

  const hasMinLength = formData.password.length >= 8;
  const isNotEntirelyNumeric =
    formData.password.length > 0 && !/^\d+$/.test(formData.password);
  const passwordsMatch =
    Boolean(formData.password) && formData.password === formData.confirm_password;

  return (
    <div className="row justify-content-center py-2 py-md-4">
      <div className="col-12 col-sm-11 col-md-8 col-lg-6">
        <div className="nxc-auth-card p-4 p-md-5">
          <div className="text-center mb-4">
            <div className="d-inline-flex align-items-center gap-2 mb-3">
              <span className="nxc-brand-mark" aria-hidden="true">
                <UserIcon size={17} />
              </span>
              <span className="fw-bold fs-5 nxc-heading">{appName}</span>
            </div>
            <h1 className="h3 nxc-heading mb-1">Create Account</h1>
            <p className="text-muted small mb-0">
              Register to save addresses, place orders, and access the AI Product Assistant.
            </p>
          </div>

          {formError && (
            <div className="alert alert-danger small" role="alert">
              {formError}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate>
            <div className="row g-3">
              <div className="col-12 col-sm-6">
                <label htmlFor="register-first-name" className="form-label small fw-semibold">
                  First Name
                </label>
                <input
                  id="register-first-name"
                  name="first_name"
                  type="text"
                  className={`form-control nxc-input ${fieldErrors.first_name ? 'is-invalid' : ''}`}
                  value={formData.first_name}
                  onChange={handleChange}
                  autoComplete="given-name"
                  disabled={isSubmitting}
                  required
                />
                {fieldErrors.first_name && (
                  <div className="invalid-feedback">{fieldErrors.first_name}</div>
                )}
              </div>

              <div className="col-12 col-sm-6">
                <label htmlFor="register-last-name" className="form-label small fw-semibold">
                  Last Name
                </label>
                <input
                  id="register-last-name"
                  name="last_name"
                  type="text"
                  className={`form-control nxc-input ${fieldErrors.last_name ? 'is-invalid' : ''}`}
                  value={formData.last_name}
                  onChange={handleChange}
                  autoComplete="family-name"
                  disabled={isSubmitting}
                  required
                />
                {fieldErrors.last_name && (
                  <div className="invalid-feedback">{fieldErrors.last_name}</div>
                )}
              </div>

              <div className="col-12">
                <label htmlFor="register-username" className="form-label small fw-semibold">
                  Username
                </label>
                <input
                  id="register-username"
                  name="username"
                  type="text"
                  className={`form-control nxc-input ${fieldErrors.username ? 'is-invalid' : ''}`}
                  value={formData.username}
                  onChange={handleChange}
                  autoComplete="username"
                  disabled={isSubmitting}
                  required
                />
                {fieldErrors.username && (
                  <div className="invalid-feedback">{fieldErrors.username}</div>
                )}
              </div>

              <div className="col-12">
                <label htmlFor="register-email" className="form-label small fw-semibold">
                  Email Address
                </label>
                <input
                  id="register-email"
                  name="email"
                  type="email"
                  className={`form-control nxc-input ${fieldErrors.email ? 'is-invalid' : ''}`}
                  value={formData.email}
                  onChange={handleChange}
                  autoComplete="email"
                  disabled={isSubmitting}
                  required
                />
                {fieldErrors.email && (
                  <div className="invalid-feedback">{fieldErrors.email}</div>
                )}
              </div>

              <div className="col-12">
                <label htmlFor="register-password" className="form-label small fw-semibold">
                  Password
                </label>
                <div className="input-group has-validation">
                  <input
                    id="register-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    className={`form-control nxc-input ${fieldErrors.password ? 'is-invalid' : ''}`}
                    value={formData.password}
                    onChange={handleChange}
                    autoComplete="new-password"
                    disabled={isSubmitting}
                    required
                  />
                  <button
                    type="button"
                    className="btn btn-outline-secondary d-inline-flex align-items-center justify-content-center"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    disabled={isSubmitting}
                  >
                    {showPassword ? <EyeOffIcon size={17} /> : <EyeIcon size={17} />}
                  </button>
                  {fieldErrors.password && (
                    <div className="invalid-feedback">{fieldErrors.password}</div>
                  )}
                </div>

                {/* Live Password Guidance Checklist */}
                <ul className="list-unstyled mt-2 mb-0 d-flex flex-column gap-1 nxc-caption">
                  <li className={`d-inline-flex align-items-center gap-1 ${hasMinLength ? 'text-success fw-semibold' : 'text-muted'}`}>
                    <CheckIcon size={13} />
                    <span>At least 8 characters</span>
                  </li>
                  <li className={`d-inline-flex align-items-center gap-1 ${isNotEntirelyNumeric ? 'text-success fw-semibold' : 'text-muted'}`}>
                    <CheckIcon size={13} />
                    <span>Includes non-numeric characters</span>
                  </li>
                  <li className={`d-inline-flex align-items-center gap-1 ${passwordsMatch ? 'text-success fw-semibold' : 'text-muted'}`}>
                    <CheckIcon size={13} />
                    <span>Matches password confirmation</span>
                  </li>
                </ul>
              </div>

              <div className="col-12">
                <label htmlFor="register-confirm-password" className="form-label small fw-semibold">
                  Confirm Password
                </label>
                <div className="input-group has-validation">
                  <input
                    id="register-confirm-password"
                    name="confirm_password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    className={`form-control nxc-input ${fieldErrors.confirm_password ? 'is-invalid' : ''}`}
                    value={formData.confirm_password}
                    onChange={handleChange}
                    autoComplete="new-password"
                    disabled={isSubmitting}
                    required
                  />
                  <button
                    type="button"
                    className="btn btn-outline-secondary d-inline-flex align-items-center justify-content-center"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={
                      showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                    }
                    disabled={isSubmitting}
                  >
                    {showConfirmPassword ? <EyeOffIcon size={17} /> : <EyeIcon size={17} />}
                  </button>
                  {fieldErrors.confirm_password && (
                    <div className="invalid-feedback">{fieldErrors.confirm_password}</div>
                  )}
                </div>
              </div>
            </div>

            <div className="d-grid mt-4">
              <button
                type="submit"
                className="nxc-btn nxc-btn-primary py-2"
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <>
                    <span
                      className="spinner-border spinner-border-sm"
                      role="status"
                      aria-hidden="true"
                    />
                    <span>Creating Account...</span>
                  </>
                ) : (
                  'Create Account'
                )}
              </button>
            </div>
          </form>

          <hr className="my-4" />
          <p className="text-center text-muted small mb-0">
            Already have an account?{' '}
            <Link to="/login" className="text-decoration-none fw-semibold">
              Sign in here
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export default RegisterPage;
