import { Link } from 'react-router-dom';

/**
 * Shared page header supporting backward-compatible title/subtitle/badge props
 * plus optional eyebrow, breadcrumbs/breadcrumbSlot, description, and actions.
 */
function PageHeader({
  title,
  subtitle,
  description,
  badge,
  eyebrow,
  breadcrumbs,
  breadcrumbSlot,
  actions,
  className = '',
}) {
  const resolvedDescription = subtitle ?? description;
  const hasBreadcrumbArray = Array.isArray(breadcrumbs) && breadcrumbs.length > 0;

  return (
    <header className={`mb-4 ${className}`.trim()}>
      {breadcrumbSlot ? (
        <div className="mb-2">{breadcrumbSlot}</div>
      ) : hasBreadcrumbArray ? (
        <nav aria-label="Breadcrumb" className="mb-2">
          <ol className="breadcrumb small mb-0">
            {breadcrumbs.map((crumb, index) => {
              const isLast = index === breadcrumbs.length - 1;
              return (
                <li
                  key={`${crumb.label}-${index}`}
                  className={`breadcrumb-item${isLast ? ' active' : ''}`}
                  aria-current={isLast ? 'page' : undefined}
                >
                  {crumb.to && !isLast ? (
                    <Link to={crumb.to} className="text-decoration-none">
                      {crumb.label}
                    </Link>
                  ) : (
                    crumb.label
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
      ) : null}

      <div className="d-flex flex-column flex-md-row justify-content-between align-items-md-center gap-3">
        <div>
          {eyebrow && (
            <div className="mb-2">
              <span className="nxc-eyebrow-badge">{eyebrow}</span>
            </div>
          )}
          <h1 className="h3 nxc-heading mb-1">{title}</h1>
          {resolvedDescription && (
            <p className="text-muted mb-0">{resolvedDescription}</p>
          )}
        </div>

        {(badge || actions) && (
          <div className="d-flex flex-wrap align-items-center gap-2 align-self-start align-self-md-center">
            {badge && (
              <span className="badge text-bg-primary px-3 py-2">{badge}</span>
            )}
            {actions}
          </div>
        )}
      </div>
    </header>
  );
}

export default PageHeader;
