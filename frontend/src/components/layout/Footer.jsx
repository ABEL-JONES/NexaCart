import { Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { CheckIcon, PackageIcon, SparklesIcon } from '../common/Icons';

function Footer() {
  const appName = import.meta.env.VITE_APP_NAME || 'NexaCart';
  const currentYear = new Date().getFullYear();
  const { isAuthenticated } = useAuth();

  return (
    <footer className="nxc-footer pt-5 pb-4 mt-auto">
      <div className="container">
        <div className="row g-4 pb-4 border-bottom border-secondary border-opacity-25">
          {/* Brand & Customer Trust Column */}
          <div className="col-12 col-lg-4">
            <Link
              to="/"
              className="d-inline-flex align-items-center gap-2 text-white text-decoration-none fw-bold fs-5 mb-3"
            >
              <span className="nxc-brand-mark" aria-hidden="true">
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 2L3 7v10l9 5 9-5V7l-9-5z" />
                  <path d="M12 22V12" />
                  <path d="M21 7l-9 5-9-5" />
                </svg>
              </span>
              <span style={{ letterSpacing: '-0.02em' }}>{appName}</span>
            </Link>
            <p className="small mb-3" style={{ maxWidth: '34ch', color: '#CBD5E1' }}>
              Curated technology and electronics shopping paired with instant answers
              grounded directly in official product manuals and warranty sheets.
            </p>
            <div className="d-flex flex-column gap-2 small">
              <div className="d-inline-flex align-items-center gap-2 text-light">
                <CheckIcon size={15} className="text-info" />
                <span>Verified Product Documentation</span>
              </div>
              <div className="d-inline-flex align-items-center gap-2 text-light">
                <PackageIcon size={15} className="text-info" />
                <span>Cash on Delivery (COD) Available</span>
              </div>
            </div>
          </div>

          {/* Shop Navigation */}
          <div className="col-6 col-md-4 col-lg-2">
            <h2 className="h6 text-white fw-semibold mb-3">Shop</h2>
            <ul className="list-unstyled small d-flex flex-column gap-2 mb-0">
              <li>
                <Link to="/" className="nxc-footer-link">
                  Home
                </Link>
              </li>
              <li>
                <Link to="/products" className="nxc-footer-link">
                  All Products
                </Link>
              </li>
              <li>
                <Link to="/products?ordering=-created_at" className="nxc-footer-link">
                  Latest Arrivals
                </Link>
              </li>
              <li>
                <Link to="/cart" className="nxc-footer-link">
                  Shopping Cart
                </Link>
              </li>
            </ul>
          </div>

          {/* Customer Account Links */}
          <div className="col-6 col-md-4 col-lg-3">
            <h2 className="h6 text-white fw-semibold mb-3">Account</h2>
            <ul className="list-unstyled small d-flex flex-column gap-2 mb-0">
              <li>
                <Link to="/orders" className="nxc-footer-link">
                  My Orders
                </Link>
              </li>
              <li>
                <Link to="/profile" className="nxc-footer-link">
                  Profile &amp; Addresses
                </Link>
              </li>
              {!isAuthenticated && (
                <>
                  <li>
                    <Link to="/login" className="nxc-footer-link">
                      Sign In
                    </Link>
                  </li>
                  <li>
                    <Link to="/register" className="nxc-footer-link">
                      Create Account
                    </Link>
                  </li>
                </>
              )}
            </ul>
          </div>

          {/* AI Assistant CTA Column */}
          <div className="col-12 col-md-4 col-lg-3">
            <h2 className="h6 text-white fw-semibold mb-3 d-inline-flex align-items-center gap-2">
              <SparklesIcon size={16} className="text-info" />
              <span>AI Product Assistant</span>
            </h2>
            <p className="small mb-3" style={{ color: '#CBD5E1' }}>
              Check device specs, compatibility, warranty coverage, and setup guidance
              before you buy.
            </p>
            <Link
              to="/assistant"
              className="nxc-btn nxc-btn-primary btn-sm py-2 px-3"
            >
              <SparklesIcon size={15} />
              <span>Open AI Assistant</span>
            </Link>
          </div>
        </div>

        <div className="pt-3 d-flex flex-column flex-sm-row justify-content-between align-items-center small gap-2">
          <span>
            &copy; {currentYear} {appName}. All rights reserved.
          </span>
          <span className="text-center text-sm-end">
            Catalog specifications &amp; AI answers backed by uploaded documentation
          </span>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
