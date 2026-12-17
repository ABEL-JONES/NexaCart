import { Link } from 'react-router-dom';
import { PackageIcon } from '../components/common/Icons';
import PageHeader from '../components/common/PageHeader';

function NotFoundPage() {
  return (
    <div>
      <PageHeader
        eyebrow="Navigation"
        title="Page Not Found"
        subtitle="The requested page could not be found or may have moved."
        badge="404"
      />
      <div className="nxc-card p-4 p-md-5 text-center">
        <div className="d-inline-flex align-items-center justify-content-center rounded-circle p-3 mb-3 bg-light text-muted">
          <PackageIcon size={32} />
        </div>
        <h2 className="h4 nxc-heading mb-2">Nothing Here</h2>
        <p className="text-muted mb-4" style={{ maxWidth: '42ch', marginInline: 'auto' }}>
          The requested route does not exist in the application.
        </p>
        <div className="d-flex flex-wrap justify-content-center gap-2">
          <Link className="nxc-btn nxc-btn-primary" to="/">
            Return Home
          </Link>
          <Link className="nxc-btn nxc-btn-secondary" to="/products">
            Browse Products
          </Link>
        </div>
      </div>
    </div>
  );
}

export default NotFoundPage;
