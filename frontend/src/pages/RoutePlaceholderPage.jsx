import { Link } from 'react-router-dom';
import PageHeader from '../components/common/PageHeader';

function RoutePlaceholderPage({ title, badge, description }) {
  return (
    <div>
      <PageHeader title={title} badge={badge} />
      <div className="nexacart-card p-4 shadow-sm">
        <p className="mb-3">{description}</p>
        <Link className="btn btn-primary btn-sm" to="/">
          Back to Home
        </Link>
      </div>
    </div>
  );
}

export default RoutePlaceholderPage;
