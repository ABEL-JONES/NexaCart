import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import CategoryFormModal from '../components/admin/CategoryFormModal';
import {
  CartIcon,
  CheckIcon,
  ChevronIcon,
  CloseIcon,
  EditIcon,
  EyeIcon,
  EyeOffIcon,
  MenuIcon,
  PackageIcon,
  SearchIcon,
  SparklesIcon,
  TrashIcon,
  UploadIcon,
  UserIcon,
  WarningIcon,
} from '../components/common/Icons';
import PageHeader from '../components/common/PageHeader';
import ProductImage from '../components/common/ProductImage';
import {
  CategoryCardSkeleton,
  CategoryGridSkeleton,
  ProductCardSkeleton,
  ProductGridSkeleton,
  RouteFallback,
  SkeletonBlock,
  SkeletonText,
} from '../components/common/Skeletons';
import MainLayout from '../layouts/MainLayout';
import { AuthProvider } from '../context/AuthContext';
import { CartProvider } from '../context/CartContext';

describe('ProductImage presets and backward compatibility', () => {
  it('supports size presets while preserving object-fit contain image rendering', () => {
    const presets = [
      ['card', 'nxc-media-card'],
      ['category', 'nxc-media-category'],
      ['detail', 'nxc-media-detail'],
      ['thumb-sm', 'nxc-media-thumb-sm'],
      ['thumb-md', 'nxc-media-thumb-md'],
    ];

    for (const [size, expectedClass] of presets) {
      const { container, unmount } = render(
        <ProductImage
          src="/media/products/sample.png"
          alt={`Sample ${size}`}
          size={size}
        />
      );
      const frame = container.firstChild;
      expect(frame).toHaveClass(expectedClass);
      expect(frame).toHaveClass('nexacart-media-frame');
      const img = screen.getByRole('img', { name: `Sample ${size}` });
      expect(img).toHaveClass('nexacart-media-img');
      unmount();
    }
  });

  it('preserves default and explicit heightClass props and handles broken image fallback', () => {
    const { container, rerender } = render(
      <ProductImage src="/media/products/broken.png" alt="Laptop" />
    );
    expect(container.firstChild).toHaveClass('nexacart-media-box');

    const img = screen.getByRole('img', { name: 'Laptop' });
    fireEvent.error(img);
    expect(screen.getByText('No image available')).toBeInTheDocument();

    rerender(
      <ProductImage
        src={null}
        alt="Thumb"
        size="thumb-sm"
        fallbackLabel="Compact fallback"
      />
    );
    const fallbackBox = screen.getByRole('img', { name: 'Thumb' });
    expect(fallbackBox).toHaveClass('nxc-media-thumb-sm');
    expect(fallbackBox).toHaveClass('nexacart-media-fallback');

    rerender(
      <ProductImage
        src="/media/products/ok.png"
        alt="Detail"
        heightClass="nexacart-detail-media-box"
      />
    );
    expect(container.firstChild).toHaveClass('nexacart-detail-media-box');
  });
});

describe('PageHeader API and backward compatibility', () => {
  it('renders legacy title, subtitle, and badge props unchanged', () => {
    render(
      <MemoryRouter>
        <PageHeader
          title="Product Catalog"
          subtitle="Browse active products"
          badge="Staff Portal"
        />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'Product Catalog' })
    ).toBeInTheDocument();
    expect(screen.getByText('Browse active products')).toBeInTheDocument();
    expect(screen.getByText('Staff Portal')).toBeInTheDocument();
  });

  it('renders optional eyebrow, breadcrumbs, description, and actions', () => {
    render(
      <MemoryRouter>
        <PageHeader
          eyebrow="Electronics"
          title="Audio Gear"
          description="Studio-grade headphones and speakers."
          breadcrumbs={[
            { label: 'Home', to: '/' },
            { label: 'Audio' },
          ]}
          actions={<button type="button">Compare</button>}
        />
      </MemoryRouter>
    );

    expect(screen.getByText('Electronics')).toHaveClass('nxc-eyebrow-badge');
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
    expect(screen.getByText('Audio')).toHaveAttribute('aria-current', 'page');
    expect(
      screen.getByText('Studio-grade headphones and speakers.')
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Compare' })).toBeInTheDocument();
  });
});

describe('Shared SVG Icons', () => {
  it('renders all icons as decorative by default and exposes aria-label when meaningful', () => {
    const iconComponents = [
      CartIcon,
      SearchIcon,
      UserIcon,
      MenuIcon,
      SparklesIcon,
      EyeIcon,
      EyeOffIcon,
      CheckIcon,
      WarningIcon,
      TrashIcon,
      EditIcon,
      UploadIcon,
      ChevronIcon,
      CloseIcon,
      PackageIcon,
    ];

    const { container } = render(
      <div>
        {iconComponents.map((IconComponent, index) => (
          <IconComponent key={index} size={20} className="nxc-test-icon" />
        ))}
        <ChevronIcon direction="right" label="Next item" />
        <SparklesIcon ariaLabel="AI assistant" />
      </div>
    );

    const svgs = container.querySelectorAll('svg');
    expect(svgs).toHaveLength(iconComponents.length + 2);

    for (let i = 0; i < iconComponents.length; i += 1) {
      expect(svgs[i]).toHaveAttribute('aria-hidden', 'true');
      expect(svgs[i]).toHaveAttribute('width', '20');
      expect(svgs[i]).toHaveClass('nxc-test-icon');
    }

    expect(screen.getByRole('img', { name: 'Next item' })).not.toHaveAttribute(
      'aria-hidden'
    );
    expect(screen.getByRole('img', { name: 'AI assistant' })).not.toHaveAttribute(
      'aria-hidden'
    );
  });
});

describe('Skeleton loader components', () => {
  it('renders individual and grid skeletons with accessible loading status', () => {
    const { container } = render(
      <div>
        <SkeletonBlock width="120px" height="16px" rounded />
        <SkeletonText lines={2} />
        <ProductCardSkeleton />
        <CategoryCardSkeleton />
        <ProductGridSkeleton count={3} statusLabel="Loading grid products..." />
        <CategoryGridSkeleton count={2} statusLabel="Loading grid categories..." />
      </div>
    );

    expect(screen.getByText('Loading grid products...')).toBeInTheDocument();
    expect(screen.getByText('Loading grid categories...')).toBeInTheDocument();
    expect(container.querySelectorAll('.nxc-skeleton').length).toBeGreaterThan(10);
  });

  it('renders RouteFallback skeleton with accessible status message', () => {
    render(<RouteFallback label="Loading catalog..." />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading catalog...');
  });
});

describe('Phase 6 modal keyboard & focus accessibility and skip navigation', () => {
  it('focuses modal dialog on open, handles Escape key safely, and restores trigger focus on close', () => {
    const onSave = vi.fn();

    function ModalHarness({ submitting = false }) {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Open Category Dialog
          </button>
          {open && (
            <CategoryFormModal
              isSubmitting={submitting}
              onSave={onSave}
              onClose={() => setOpen(false)}
            />
          )}
        </div>
      );
    }

    const { rerender } = render(<ModalHarness submitting={false} />);
    const triggerButton = screen.getByRole('button', { name: 'Open Category Dialog' });
    triggerButton.focus();
    expect(document.activeElement).toBe(triggerButton);

    fireEvent.click(triggerButton);
    const dialog = screen.getByRole('dialog');
    expect(document.activeElement).toBe(dialog);

    // While submitting, Escape must not close the modal
    rerender(<ModalHarness submitting />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    // When idle, Escape closes the modal and restores focus to the trigger button
    rerender(<ModalHarness submitting={false} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(triggerButton);
  });

  it('renders a keyboard skip-to-main-content link targeting #main-content in MainLayout', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider>
          <CartProvider>
            <Routes>
              <Route element={<MainLayout />}>
                <Route path="/" element={<div>Home Body</div>} />
              </Route>
            </Routes>
          </CartProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    const skipLink = screen.getByRole('link', { name: /skip to main content/i });
    expect(skipLink).toHaveAttribute('href', '#main-content');
    expect(document.getElementById('main-content')).toHaveAttribute('tabindex', '-1');
  });
});
