import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { EyeIcon, EyeOffIcon, UserIcon } from '../components/common/Icons';
import { useAuth } from '../hooks/useAuth';

function LoginPage() {
  const appName = import.meta.env.VITE_APP_NAME || 'NexaCart';
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated, login, isSubmitting, authError, clearAuthError } = useAuth();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');

  const fromLocation = location.state?.from;
  const redirectTarget = fromLocation?.pathname
    ? `${fromLocation.pathname}${fromLocation.search || ''}`
    : '/';
  const successMessage = location.state?.successMessage || '';

  if (isAuthenticated) {
    return <Navigate to={redirectTarget} replace />;
  }

  function validateForm() {
    const errors = {};
    if (!username.trim()) {
      errors.username = 'Username is required.';
    }
    if (!password) {
      errors.password = 'Password is required.';
    }
    return errors;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    if (authError) {
      clearAuthError();
    }

    const errors = validateForm();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    try {
      await login({ username, password });
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      setFormError(err?.message || 'Invalid username or password.');
    }
  }

  const displayedError = formError || authError;

  return (
    <div className="row justify-content-center py-2 py-md-4">
      <div className="col-12 col-sm-10 col-md-7 col-lg-5">
        <div className="nxc-auth-card p-4 p-md-5">
          <div className="text-center mb-4">
            <div className="d-inline-flex align-items-center gap-2 mb-3">
              <span className="nxc-brand-mark" aria-hidden="true">
                <UserIcon size={17} />
              </span>
              <span className="fw-bold fs-5 nxc-heading">{appName}</span>
            </div>
            <h1 className="h3 nxc-heading mb-1">Sign In</h1>
            <p className="text-muted small mb-0">
              Sign in with your {appName} username and password to continue.
            </p>
          </div>

          {successMessage && (
            <div className="alert alert-success small" role="status">
              {successMessage}
            </div>
          )}

          {displayedError && (
            <div className="alert alert-danger small" role="alert">
              {displayedError}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate>
            <div className="mb-3">
              <label htmlFor="login-username" className="form-label small fw-semibold">
                Username
              </label>
              <input
                id="login-username"
                name="username"
                type="text"
                className={`form-control nxc-input ${fieldErrors.username ? 'is-invalid' : ''}`}
                placeholder="Enter your username"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (fieldErrors.username) {
                    setFieldErrors((prev) => ({ ...prev, username: '' }));
                  }
                  if (formError) setFormError('');
                }}
                autoComplete="username"
                disabled={isSubmitting}
                required
              />
              {fieldErrors.username && (
                <div className="invalid-feedback">{fieldErrors.username}</div>
              )}
            </div>

            <div className="mb-4">
              <label htmlFor="login-password" className="form-label small fw-semibold">
                Password
              </label>
              <div className="input-group has-validation">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  className={`form-control nxc-input ${fieldErrors.password ? 'is-invalid' : ''}`}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (fieldErrors.password) {
                      setFieldErrors((prev) => ({ ...prev, password: '' }));
                    }
                    if (formError) setFormError('');
                  }}
                  autoComplete="current-password"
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
            </div>

            <div className="d-grid">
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
                    <span>Signing In...</span>
                  </>
                ) : (
                  'Sign In'
                )}
              </button>
            </div>
          </form>

          <hr className="my-4" />
          <p className="text-center text-muted small mb-0">
            New to {appName}?{' '}
            <Link to="/register" className="text-decoration-none fw-semibold">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export default LoginPage;
