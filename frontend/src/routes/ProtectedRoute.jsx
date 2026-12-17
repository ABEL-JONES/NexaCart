import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

/**
 * Route guard for authenticated customer and administrator routes.
 * Note: Frontend guards improve UX only; Django backend permissions remain authoritative.
 */
function ProtectedRoute({ requireAdmin = false, redirectTo = '/login' }) {
  const location = useLocation();
  const { isAuthenticated, isAdmin, isInitializing } = useAuth();

  if (isInitializing) {
    return (
      <div className="d-flex justify-content-center align-items-center py-5">
        <div className="spinner-border text-primary me-2" role="status" aria-hidden="true" />
        <span className="text-muted">Restoring authentication session...</span>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to={redirectTo} state={{ from: location }} replace />;
  }

  if (requireAdmin && !isAdmin) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}

export default ProtectedRoute;
