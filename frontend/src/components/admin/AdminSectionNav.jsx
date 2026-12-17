import { NavLink } from 'react-router-dom';
import {
  CheckIcon,
  EditIcon,
  PackageIcon,
  SparklesIcon,
  UploadIcon,
} from '../common/Icons';

const ADMIN_SECTIONS = [
  { label: 'Dashboard', to: '/admin', end: true, Icon: SparklesIcon },
  { label: 'Products', to: '/admin/products', end: false, Icon: PackageIcon },
  { label: 'Categories', to: '/admin/categories', end: false, Icon: EditIcon },
  { label: 'Orders', to: '/admin/orders', end: false, Icon: CheckIcon },
  { label: 'Documents', to: '/admin/documents', end: false, Icon: UploadIcon },
];

function AdminSectionNav({ onNavigate }) {
  return (
    <nav aria-label="Admin sections">
      <ul className="nav flex-column gap-1">
        {ADMIN_SECTIONS.map(({ label, to, end, Icon }) => (
          <li key={to} className="nav-item">
            <NavLink
              to={to}
              end={end}
              onClick={onNavigate}
              className={({ isActive }) =>
                `nxc-admin-nav-link${isActive ? ' active' : ''}`
              }
            >
              <Icon size={16} />
              <span>{label}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default AdminSectionNav;
