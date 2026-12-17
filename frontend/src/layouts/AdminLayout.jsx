import { Suspense, useState } from 'react';
import { Link, Outlet } from 'react-router-dom';
import AdminSectionNav from '../components/admin/AdminSectionNav';
import { RouteFallback } from '../components/common/Skeletons';
import {
  ChevronIcon,
  CloseIcon,
  MenuIcon,
  PackageIcon,
} from '../components/common/Icons';

function AdminLayout() {
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  return (
    <div className="nxc-admin-shell">
      <aside className="nxc-admin-sidebar" aria-label="Admin navigation">
        <div className="d-flex align-items-center justify-content-between gap-2 pb-3 mb-3 border-bottom border-secondary border-opacity-25">
          <div className="d-flex align-items-center gap-2">
            <span className="nxc-brand-mark" aria-hidden="true">
              <PackageIcon size={16} />
            </span>
            <div>
              <div className="fw-bold small text-white">NexaCart Admin</div>
              <div style={{ fontSize: '0.72rem', color: '#94A3B8' }}>
                Staff Workspace
              </div>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-outline-light btn-sm d-inline-flex d-lg-none align-items-center gap-1"
            aria-expanded={isMobileSidebarOpen}
            aria-controls="adminSidebarNavPanel"
            aria-label="Toggle admin menu"
            onClick={() => setIsMobileSidebarOpen((prev) => !prev)}
          >
            {isMobileSidebarOpen ? <CloseIcon size={15} /> : <MenuIcon size={15} />}
          </button>
        </div>

        <div
          id="adminSidebarNavPanel"
          className={`collapse d-lg-block ${isMobileSidebarOpen ? 'show' : ''}`}
        >
          <AdminSectionNav onNavigate={() => setIsMobileSidebarOpen(false)} />

          <div className="pt-3 mt-3 border-top border-secondary border-opacity-25">
            <Link
              to="/"
              onClick={() => setIsMobileSidebarOpen(false)}
              className="nxc-admin-nav-link small"
            >
              <ChevronIcon direction="left" size={14} />
              <span>Return to Storefront</span>
            </Link>
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        <Suspense fallback={<RouteFallback label="Loading admin section..." />}>
          <Outlet />
        </Suspense>
      </div>
    </div>
  );
}

export default AdminLayout;
