import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useCart } from '../../hooks/useCart';
import { getCategories } from '../../services/categoryService';
import { CATEGORIES_UPDATED_EVENT } from '../../services/endpoints';
import {
  CartIcon,
  ChevronIcon,
  CloseIcon,
  MenuIcon,
  SearchIcon,
  SparklesIcon,
  UserIcon,
} from '../common/Icons';

function Navbar() {
  const appName = import.meta.env.VITE_APP_NAME || 'NexaCart';
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isAuthenticated, isAdmin, logout } = useAuth();
  const isAdminRoute =
    location.pathname === '/admin' || location.pathname.startsWith('/admin/');
  const { totalItems } = useCart();

  const [categories, setCategories] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isCategoryMenuOpen, setIsCategoryMenuOpen] = useState(false);
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);

  const navRef = useRef(null);

  const refreshCategories = useCallback((isCancelled = () => false) => {
    getCategories()
      .then((list) => {
        if (!isCancelled()) setCategories(list);
      })
      .catch(() => {
        if (!isCancelled()) setCategories([]);
      });
  }, []);

  useEffect(() => {
    let cancelled = false;
    const isCancelled = () => cancelled;

    refreshCategories(isCancelled);

    function handleCategoriesUpdated() {
      refreshCategories(isCancelled);
    }

    window.addEventListener(CATEGORIES_UPDATED_EVENT, handleCategoriesUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener(CATEGORIES_UPDATED_EVENT, handleCategoriesUpdated);
    };
  }, [refreshCategories]);

  useEffect(() => {
    function handleOutsideClick(event) {
      if (navRef.current && !navRef.current.contains(event.target)) {
        setIsCategoryMenuOpen(false);
        setIsAccountMenuOpen(false);
      }
    }

    function handleEscape(event) {
      if (event.key === 'Escape') {
        setIsCategoryMenuOpen(false);
        setIsAccountMenuOpen(false);
      }
    }

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  function closeMenus() {
    setIsMobileMenuOpen(false);
    setIsCategoryMenuOpen(false);
    setIsAccountMenuOpen(false);
  }

  function handleSearchSubmit(event) {
    event.preventDefault();
    const trimmed = searchQuery.trim();
    closeMenus();
    if (trimmed) {
      navigate(`/products?search=${encodeURIComponent(trimmed)}`);
    } else {
      navigate('/products');
    }
  }

  function handleLogout() {
    closeMenus();
    logout();
    navigate('/login', { replace: true });
  }

  return (
    <nav
      ref={navRef}
      className="navbar navbar-expand-lg navbar-dark nxc-navbar shadow-sm sticky-top py-2"
    >
      <div className="container">
        <Link
          className="navbar-brand fw-bold d-flex align-items-center gap-2 text-white me-lg-4"
          to="/"
          onClick={closeMenus}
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

        <button
          className="navbar-toggler border-secondary-subtle p-2"
          type="button"
          onClick={() => setIsMobileMenuOpen((prev) => !prev)}
          aria-controls="nexacartNavbar"
          aria-expanded={isMobileMenuOpen}
          aria-label="Toggle navigation"
        >
          {isMobileMenuOpen ? <CloseIcon size={20} /> : <MenuIcon size={20} />}
        </button>

        <div
          className={`collapse navbar-collapse ${isMobileMenuOpen ? 'show' : ''}`}
          id="nexacartNavbar"
        >
          <ul className="navbar-nav me-auto mb-2 mb-lg-0 gap-lg-1 align-items-lg-center">
            <li className="nav-item">
              <NavLink
                className={({ isActive }) =>
                  `nav-link nxc-nav-link${isActive ? ' active' : ''}`
                }
                to="/"
                end
                onClick={closeMenus}
              >
                Home
              </NavLink>
            </li>

            <li className="nav-item">
              <NavLink
                className={({ isActive }) =>
                  `nav-link nxc-nav-link${isActive ? ' active' : ''}`
                }
                to="/products"
                onClick={closeMenus}
              >
                Shop
              </NavLink>
            </li>

            <li className="nav-item dropdown">
              <button
                type="button"
                className="nav-link nxc-nav-link btn btn-link border-0 text-decoration-none d-inline-flex align-items-center gap-1 w-100 justify-content-between justify-content-lg-start"
                aria-expanded={isCategoryMenuOpen}
                aria-haspopup="menu"
                onClick={() => {
                  setIsCategoryMenuOpen((prev) => !prev);
                  setIsAccountMenuOpen(false);
                }}
              >
                <span>Categories</span>
                <ChevronIcon direction={isCategoryMenuOpen ? 'up' : 'down'} size={14} />
              </button>
              <ul
                className={`dropdown-menu nxc-dropdown-menu ${
                  isCategoryMenuOpen ? 'show' : ''
                }`}
              >
                <li>
                  <Link
                    className="dropdown-item fw-semibold"
                    to="/products"
                    onClick={closeMenus}
                  >
                    All Products
                  </Link>
                </li>
                {categories.length > 0 && <li className="dropdown-divider my-1" />}
                {categories.map((cat) => (
                  <li key={cat.id}>
                    <Link
                      className="dropdown-item"
                      to={`/products?category=${cat.id}`}
                      onClick={closeMenus}
                    >
                      {cat.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </li>

            <li className="nav-item">
              <NavLink
                className={({ isActive }) =>
                  `nav-link nxc-nav-link d-inline-flex align-items-center gap-1${
                    isActive ? ' active' : ''
                  }`
                }
                to="/assistant"
                onClick={closeMenus}
              >
                <SparklesIcon size={15} className="text-info" />
                <span>AI Assistant</span>
              </NavLink>
            </li>

            {isAuthenticated && isAdmin && (
              <li className="nav-item">
                <NavLink
                  className={({ isActive }) =>
                    `nav-link nxc-nav-link${isActive || isAdminRoute ? ' active' : ''}`
                  }
                  to="/admin"
                  onClick={closeMenus}
                >
                  Admin
                </NavLink>
              </li>
            )}
          </ul>

          <div className="d-flex flex-column flex-lg-row align-items-stretch align-items-lg-center gap-2 pt-2 pt-lg-0">
            <form
              role="search"
              onSubmit={handleSearchSubmit}
              className="nxc-nav-search d-none d-lg-flex"
            >
              <SearchIcon size={15} className="text-secondary" />
              <input
                type="search"
                className="nxc-nav-search-input"
                placeholder="Search products..."
                aria-label="Search products"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <button
                type="submit"
                className="btn btn-sm nxc-btn-primary py-1 px-2"
                aria-label="Submit search"
              >
                Go
              </button>
            </form>

            <div className="d-flex flex-wrap align-items-center gap-2">
              <Link
                to="/cart"
                onClick={closeMenus}
                className="nxc-nav-cart-btn"
                aria-label={`Shopping cart, ${totalItems} ${totalItems === 1 ? 'item' : 'items'}`}
              >
                <CartIcon size={17} />
                <span>Cart</span>
                <span
                  className={`badge rounded-pill nxc-tabular-nums ${
                    totalItems > 0 ? 'text-bg-primary' : 'bg-secondary bg-opacity-50 text-white'
                  }`}
                >
                  {totalItems}
                </span>
              </Link>

              {isAuthenticated ? (
                <div className="dropdown">
                  <button
                    type="button"
                    className="nxc-nav-account-btn"
                    aria-expanded={isAccountMenuOpen}
                    aria-haspopup="menu"
                    onClick={() => {
                      setIsAccountMenuOpen((prev) => !prev);
                      setIsCategoryMenuOpen(false);
                    }}
                  >
                    <UserIcon size={16} />
                    <span className="fw-semibold">{user?.username}</span>
                    {isAdmin && (
                      <span className="badge text-bg-warning">Admin</span>
                    )}
                    <ChevronIcon direction={isAccountMenuOpen ? 'up' : 'down'} size={14} />
                  </button>

                  <div
                    className={`dropdown-menu dropdown-menu-end nxc-dropdown-menu ${
                      isAccountMenuOpen ? 'show' : ''
                    }`}
                  >
                    <div className="px-3 py-2 border-bottom mb-1 small text-muted">
                      Signed in as{' '}
                      <span className="text-dark fw-medium d-block text-truncate">
                        {user?.email || 'Account Member'}
                      </span>
                    </div>
                    <Link
                      className="dropdown-item"
                      to="/orders"
                      onClick={closeMenus}
                    >
                      My Orders
                    </Link>
                    <Link
                      className="dropdown-item"
                      to="/profile"
                      onClick={closeMenus}
                    >
                      Profile
                    </Link>
                    {isAdmin && (
                      <Link
                        className="dropdown-item"
                        to="/admin"
                        onClick={closeMenus}
                      >
                        Admin Portal
                      </Link>
                    )}
                    <div className="dropdown-divider my-1" />
                    <button
                      type="button"
                      className="dropdown-item text-danger fw-medium"
                      onClick={handleLogout}
                    >
                      Logout
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <NavLink
                    className="btn btn-outline-light btn-sm px-3"
                    to="/login"
                    onClick={closeMenus}
                  >
                    Login
                  </NavLink>
                  <NavLink
                    className="nxc-btn nxc-btn-primary btn-sm py-1 px-3"
                    style={{ minHeight: '2rem' }}
                    to="/register"
                    onClick={closeMenus}
                  >
                    Register
                  </NavLink>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </nav>
  );
}

export default Navbar;
