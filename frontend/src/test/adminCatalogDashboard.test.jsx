import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import AdminLayout from '../layouts/AdminLayout';
import * as addressService from '../services/addressService';
import * as authService from '../services/authService';
import * as cartService from '../services/cartService';
import * as categoryService from '../services/categoryService';
import { CATEGORIES_UPDATED_EVENT } from '../services/endpoints';
import * as orderService from '../services/orderService';
import * as productService from '../services/productService';
import { clearAuthStorage, setTokens } from '../utils/tokenStorage';

vi.mock('../services/authService', () => ({
  registerUser: vi.fn(),
  loginUser: vi.fn(),
  fetchUserProfile: vi.fn(),
}));

vi.mock('../services/cartService', () => ({
  getCart: vi.fn(),
  addCartItem: vi.fn(),
  updateCartItem: vi.fn(),
  removeCartItem: vi.fn(),
  clearUserCart: vi.fn(),
}));

vi.mock('../services/addressService', () => ({
  getAddresses: vi.fn(),
  createAddress: vi.fn(),
  updateAddress: vi.fn(),
  deleteAddress: vi.fn(),
}));

vi.mock('../services/orderService', () => ({
  placeOrder: vi.fn(),
  getOrders: vi.fn(),
  getOrderById: vi.fn(),
  cancelOrder: vi.fn(),
  getAdminDashboard: vi.fn(),
  getAdminOrders: vi.fn(),
  getAdminOrderSummary: vi.fn(),
  getAdminOrderById: vi.fn(),
  updateAdminOrderStatus: vi.fn(),
}));

vi.mock('../services/categoryService', () => ({
  getCategories: vi.fn(),
  createCategory: vi.fn(),
  updateCategory: vi.fn(),
  deleteCategory: vi.fn(),
}));

vi.mock('../services/productService', () => ({
  getProducts: vi.fn(),
  getProductById: vi.fn(),
  createProduct: vi.fn(),
  updateProduct: vi.fn(),
  deleteProduct: vi.fn(),
}));

const CUSTOMER_USER = {
  id: 2,
  username: 'alice',
  email: 'alice@example.com',
  is_staff: false,
  is_superuser: false,
};

const ADMIN_USER = {
  id: 1,
  username: 'storeadmin',
  email: 'admin@nexacart.local',
  is_staff: true,
  is_superuser: false,
};

const CATEGORIES = [
  {
    id: 1,
    name: 'Laptops',
    slug: 'laptops',
    description: 'Notebooks and ultrabooks',
    image: null,
    is_active: true,
    product_count: 2,
  },
  {
    id: 2,
    name: 'Wearables',
    slug: 'wearables',
    description: 'Smart watches',
    image: null,
    is_active: false,
    product_count: 0,
  },
];

const PRODUCTS = [
  {
    id: 10,
    name: 'HP Pavilion 15',
    slug: 'hp-pavilion-15',
    category: { id: 1, name: 'Laptops', slug: 'laptops', is_active: true },
    brand: 'HP',
    price: '55000.00',
    original_price: '60000.00',
    image: null,
    stock_quantity: 3,
    is_active: true,
    description: '15.6-inch laptop',
    specifications: { ram: '16GB' },
    warranty: '1 Year',
    compatibility: 'Windows 11',
    usage_instructions: 'Use included adapter.',
  },
  {
    id: 11,
    name: 'Legacy Tablet',
    slug: 'legacy-tablet',
    category: { id: 1, name: 'Laptops', slug: 'laptops', is_active: true },
    brand: 'OldBrand',
    price: '9000.00',
    original_price: null,
    image: null,
    stock_quantity: 0,
    is_active: false,
    description: 'Archived model',
    specifications: {},
    warranty: '',
    compatibility: '',
    usage_instructions: '',
  },
];

const DASHBOARD_DATA = {
  total_products: 5,
  active_products: 4,
  inactive_products: 1,
  total_categories: 2,
  active_categories: 1,
  inactive_categories: 1,
  total_orders: 3,
  pending_orders: 1,
  total_revenue: '1250.25',
  low_stock_threshold: 5,
  low_stock_count: 1,
  low_stock_products: [
    {
      id: 10,
      name: 'HP Pavilion 15',
      brand: 'HP',
      category_name: 'Laptops',
      stock_quantity: 3,
      price: '55000.00',
      image: null,
      is_active: true,
    },
  ],
  recent_orders: [
    {
      id: 201,
      order_number: 'NXC-20261214-000201',
      customer_username: 'alice',
      customer_email: 'alice@example.com',
      status: 'PENDING',
      payment_status: 'PENDING',
      payment_method: 'COD',
      total_amount: '55000.00',
      total_items: 1,
      created_at: '2026-12-14T11:00:00Z',
    },
  ],
  sales_overview: {
    paid_orders_count: 1,
    paid_revenue: '1250.25',
    pending_payment_orders_count: 1,
    pending_payment_amount: '55000.00',
    status_breakdown: {
      PENDING: 1,
      CONFIRMED: 0,
      PROCESSING: 0,
      SHIPPED: 0,
      DELIVERED: 1,
      CANCELLED: 1,
    },
  },
};

function renderAppAt(initialEntries = ['/admin']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <App />
    </MemoryRouter>
  );
}

describe('Phase 7.4.7 Admin Dashboard, Products & Categories Management', () => {
  beforeEach(() => {
    clearAuthStorage();
    vi.clearAllMocks();
    categoryService.getCategories.mockResolvedValue(CATEGORIES);
    productService.getProducts.mockResolvedValue(PRODUCTS);
    productService.getProductById.mockResolvedValue(PRODUCTS[0]);
    orderService.getAdminDashboard.mockResolvedValue(DASHBOARD_DATA);
    orderService.getAdminOrderSummary.mockResolvedValue({
      total_orders: 3,
      pending_orders: 1,
      confirmed_orders: 0,
      processing_orders: 0,
      shipped_orders: 0,
      delivered_orders: 1,
      cancelled_orders: 1,
    });
    orderService.getAdminOrders.mockResolvedValue([]);
    addressService.getAddresses.mockResolvedValue([]);
    cartService.getCart.mockResolvedValue({
      id: 1,
      items: [],
      total_items: 0,
      subtotal: '0.00',
      total: '0.00',
    });
  });

  it('restricts dashboard, product, and category admin routes to staff users', async () => {
    setTokens({ access: 'cust-access', refresh: 'cust-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(CUSTOMER_USER);

    renderAppAt(['/admin/products']);

    expect(
      await screen.findByRole('heading', { name: /discover products you'll love/i })
    ).toBeInTheDocument();
    expect(orderService.getAdminDashboard).not.toHaveBeenCalled();
  });

  it('renders Admin Dashboard metrics, paid-only revenue, low-stock items, sales overview, and retry on error', async () => {
    orderService.getAdminDashboard.mockRejectedValueOnce({
      isNormalizedApiError: true,
      status: 500,
      message: 'Dashboard unavailable.',
    });

    setTokens({ access: 'admin-access', refresh: 'admin-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(ADMIN_USER);

    renderAppAt(['/admin']);

    expect(await screen.findByRole('alert')).toHaveTextContent('Dashboard unavailable.');

    orderService.getAdminDashboard.mockResolvedValueOnce(DASHBOARD_DATA);
    fireEvent.click(screen.getByRole('button', { name: /^retry$/i }));

    expect(await screen.findByText('HP Pavilion 15')).toBeInTheDocument();

    // Admin section navigation tabs
    const adminNav = screen.getByRole('navigation', { name: /admin sections/i });
    expect(within(adminNav).getByRole('link', { name: /^dashboard$/i })).toHaveClass('active');
    expect(within(adminNav).getByRole('link', { name: /^products$/i })).toBeInTheDocument();
    expect(within(adminNav).getByRole('link', { name: /^categories$/i })).toBeInTheDocument();
    expect(within(adminNav).getByRole('link', { name: /^orders$/i })).toBeInTheDocument();

    // Metrics & Paid-only Revenue (COD pending 55,000 shown separately, NOT added to paid revenue)
    const metricsGrid = screen.getByLabelText(/admin dashboard summary metrics/i);
    expect(within(metricsGrid).getByText('5')).toBeInTheDocument();
    expect(within(metricsGrid).getByText('4')).toBeInTheDocument();
    expect(within(metricsGrid).getByText(/1,250\.25/)).toBeInTheDocument();
    expect(screen.getByText(/paid orders only/i)).toBeInTheDocument();
    expect(screen.getByText(/pending cod value/i)).toBeInTheDocument();
    expect(screen.getByText('3 left')).toBeInTheDocument();
    expect(screen.getByText('NXC-20261214-000201')).toBeInTheDocument();
  });

  it('supports Category CRUD, activation toggle, image validation, and safe deletion', async () => {
    setTokens({ access: 'admin-access', refresh: 'admin-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(ADMIN_USER);

    renderAppAt(['/admin/categories']);

    expect(await screen.findByText('2 products')).toBeInTheDocument();
    expect(screen.getAllByText('Laptops').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Wearables').length).toBeGreaterThanOrEqual(1);

    // Open Add Category modal & test validation + image validation
    fireEvent.click(screen.getByRole('button', { name: /\+ add category/i }));
    fireEvent.click(screen.getByRole('button', { name: /create category/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('Category name is required.');

    const badFile = new File(['abc'], 'script.txt', { type: 'text/plain' });
    fireEvent.change(screen.getByLabelText(/category image/i), {
      target: { files: [badFile] },
    });
    expect(screen.getByRole('alert')).toHaveTextContent(/unsupported image format/i);

    // Valid category creation
    categoryService.createCategory.mockResolvedValueOnce({
      id: 3,
      name: 'Audio',
      slug: 'audio',
      description: 'Headphones',
      is_active: true,
      product_count: 0,
    });
    fireEvent.change(screen.getByLabelText(/category name/i), {
      target: { value: 'Audio' },
    });
    fireEvent.change(screen.getByLabelText(/description/i), {
      target: { value: 'Headphones' },
    });
    fireEvent.click(screen.getByRole('button', { name: /create category/i }));

    await waitFor(() => {
      expect(categoryService.createCategory).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Audio', description: 'Headphones', is_active: true })
      );
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Category "Audio" created successfully.'
    );

    // Toggle category active status
    categoryService.updateCategory.mockResolvedValueOnce({
      ...CATEGORIES[1],
      is_active: true,
    });
    const catTable = screen.getByRole('table');
    const wearablesRow = within(catTable).getByText('wearables').closest('tr');
    fireEvent.click(within(wearablesRow).getByRole('button', { name: /^activate$/i }));
    await waitFor(() => {
      expect(categoryService.updateCategory).toHaveBeenCalledWith(2, { is_active: true });
    });

    // Safe deletion failure message on dependent category
    const laptopsRow = within(catTable).getByText('laptops').closest('tr');
    fireEvent.click(within(laptopsRow).getByRole('button', { name: /^delete$/i }));
    expect(
      screen.getByText(/product\(s\) currently belong to this category/i)
    ).toBeInTheDocument();

    categoryService.deleteCategory.mockRejectedValueOnce({
      isNormalizedApiError: true,
      status: 400,
      message: 'Cannot delete category "Laptops" because 2 product(s) still depend on it.',
    });
    fireEvent.click(screen.getByRole('button', { name: /confirm delete/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /2 product\(s\) still depend on it/i
    );

    // Successful delete of empty category
    const refreshedWearablesRow = within(screen.getByRole('table'))
      .getByText('wearables')
      .closest('tr');
    fireEvent.click(
      within(refreshedWearablesRow).getByRole('button', { name: /^delete$/i })
    );
    categoryService.deleteCategory.mockResolvedValueOnce();
    fireEvent.click(screen.getByRole('button', { name: /confirm delete/i }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Category "Wearables" deleted successfully.'
    );
  });

  it('supports Product CRUD, specifications editor, validation, activation, search/filter, and deletion', async () => {
    setTokens({ access: 'admin-access', refresh: 'admin-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(ADMIN_USER);

    renderAppAt(['/admin/products']);

    expect(await screen.findByText('HP Pavilion 15')).toBeInTheDocument();
    expect(screen.getByText('Legacy Tablet')).toBeInTheDocument();

    // Status filter sends isActive param
    productService.getProducts.mockResolvedValueOnce([PRODUCTS[1]]);
    fireEvent.change(screen.getByLabelText(/^status$/i), {
      target: { value: 'false' },
    });
    await waitFor(() => {
      expect(productService.getProducts).toHaveBeenCalledWith(
        expect.objectContaining({ isActive: 'false' })
      );
    });

    // Clear filters
    productService.getProducts.mockResolvedValueOnce(PRODUCTS);
    fireEvent.click(screen.getByRole('button', { name: /clear filters/i }));
    expect(await screen.findByText('HP Pavilion 15')).toBeInTheDocument();

    // Open Add Product modal and validate pricing rule
    fireEvent.click(screen.getByRole('button', { name: /\+ add product/i }));
    fireEvent.change(screen.getByLabelText(/product name/i), {
      target: { value: 'Dell XPS 13' },
    });
    fireEvent.change(screen.getByLabelText(/^brand/i), {
      target: { value: 'Dell' },
    });
    fireEvent.change(screen.getByLabelText(/description/i), {
      target: { value: 'Flagship ultrabook' },
    });
    fireEvent.change(screen.getByLabelText(/selling price/i), {
      target: { value: '95000' },
    });
    fireEvent.change(screen.getByLabelText(/original price/i), {
      target: { value: '80000' },
    });
    fireEvent.click(screen.getByRole('button', { name: /create product/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Original price must not be lower than selling price.'
    );

    // Fix original price, add specification row, submit valid product
    fireEvent.change(screen.getByLabelText(/original price/i), {
      target: { value: '105000' },
    });
    fireEvent.click(screen.getByRole('button', { name: /\+ add specification/i }));
    fireEvent.change(screen.getByLabelText(/specification key 1/i), {
      target: { value: 'Processor' },
    });
    fireEvent.change(screen.getByLabelText(/specification value 1/i), {
      target: { value: 'Intel Ultra 7' },
    });

    productService.createProduct.mockResolvedValueOnce({
      ...PRODUCTS[0],
      id: 12,
      name: 'Dell XPS 13',
    });
    fireEvent.click(screen.getByRole('button', { name: /create product/i }));

    await waitFor(() => {
      expect(productService.createProduct).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Dell XPS 13',
          brand: 'Dell',
          category: 1,
          price: '95000',
          original_price: '105000',
          specifications: { Processor: 'Intel Ultra 7' },
        })
      );
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Product "Dell XPS 13" created successfully.'
    );

    // Edit existing product -> fetches full detail via getProductById
    const hpRow = screen.getByText('HP Pavilion 15').closest('tr');
    fireEvent.click(within(hpRow).getByRole('button', { name: /^edit$/i }));

    expect(
      await screen.findByRole('heading', { name: /edit product: hp pavilion 15/i })
    ).toBeInTheDocument();
    expect(productService.getProductById).toHaveBeenCalledWith(10);

    productService.updateProduct.mockResolvedValueOnce({
      ...PRODUCTS[0],
      stock_quantity: 20,
    });
    fireEvent.change(screen.getByLabelText(/stock quantity/i), {
      target: { value: '20' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(productService.updateProduct).toHaveBeenCalledWith(
        10,
        expect.objectContaining({ stock_quantity: 20 })
      );
    });

    // Delete confirmation
    const legacyRow = screen.getByText('Legacy Tablet').closest('tr');
    fireEvent.click(within(legacyRow).getByRole('button', { name: /^delete$/i }));
    productService.deleteProduct.mockResolvedValueOnce();
    fireEvent.click(screen.getByRole('button', { name: /confirm delete/i }));
    await waitFor(() => {
      expect(productService.deleteProduct).toHaveBeenCalledWith(11);
    });
  });

  it('rejects empty stock quantity, allows explicit 0 stock, preserves blob previews, and resets file inputs', async () => {
    const createObjectUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:http://localhost:5173/preview-img-1');
    const revokeObjectUrlSpy = vi
      .spyOn(URL, 'revokeObjectURL')
      .mockImplementation(() => {});

    try {
      setTokens({ access: 'admin-access', refresh: 'admin-refresh' });
      authService.fetchUserProfile.mockResolvedValueOnce(ADMIN_USER);

      renderAppAt(['/admin/products']);

      expect(await screen.findByText('HP Pavilion 15')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /\+ add product/i }));

      const productDialog = screen.getByRole('dialog');
      expect(productDialog).toHaveClass('nexacart-admin-modal');
      const productDialogBox = productDialog.querySelector('.modal-dialog');
      expect(productDialogBox).toHaveClass('modal-dialog-scrollable');
      const productFormContent = productDialogBox.querySelector('form.modal-content');
      expect(productFormContent).not.toBeNull();
      expect(productFormContent.querySelector(':scope > .modal-header')).not.toBeNull();
      expect(productFormContent.querySelector(':scope > .modal-body')).not.toBeNull();
      expect(productFormContent.querySelector(':scope > .modal-footer')).not.toBeNull();

      fireEvent.change(screen.getByLabelText(/product name/i), {
        target: { value: 'Out of Stock Item' },
      });
      fireEvent.change(screen.getByLabelText(/^brand/i), {
        target: { value: 'Nexa' },
      });
      fireEvent.change(screen.getByLabelText(/description/i), {
        target: { value: 'Test description' },
      });
      fireEvent.change(screen.getByLabelText(/selling price/i), {
        target: { value: '1999' },
      });

      // Empty / whitespace stock quantity must be rejected instead of coercing to 0
      fireEvent.change(screen.getByLabelText(/stock quantity/i), {
        target: { value: '   ' },
      });
      fireEvent.click(screen.getByRole('button', { name: /create product/i }));
      expect(screen.getByRole('alert')).toHaveTextContent('Stock quantity is required.');
      expect(productService.createProduct).not.toHaveBeenCalled();

      // Local blob preview must render unchanged and Remove Image must reset DOM file input value
      const pngFile = new File(['pngbytes'], 'device.png', { type: 'image/png' });
      const fileInput = screen.getByLabelText(/product image/i);
      fireEvent.change(fileInput, { target: { files: [pngFile] } });

      const previewImg = await screen.findByAltText('Out of Stock Item');
      expect(previewImg).toHaveAttribute(
        'src',
        'blob:http://localhost:5173/preview-img-1'
      );

      fireEvent.click(screen.getByRole('button', { name: /remove image/i }));
      expect(screen.queryByAltText('Out of Stock Item')).not.toBeInTheDocument();
      expect(fileInput.value).toBe('');

      // Re-selecting the same file works cleanly after DOM reset
      fireEvent.change(fileInput, { target: { files: [pngFile] } });
      expect(await screen.findByAltText('Out of Stock Item')).toHaveAttribute(
        'src',
        'blob:http://localhost:5173/preview-img-1'
      );

      // Explicit stock '0' remains valid
      fireEvent.change(screen.getByLabelText(/stock quantity/i), {
        target: { value: '0' },
      });
      productService.createProduct.mockResolvedValueOnce({
        ...PRODUCTS[0],
        id: 50,
        name: 'Out of Stock Item',
        stock_quantity: 0,
      });
      fireEvent.click(screen.getByRole('button', { name: /create product/i }));

      await waitFor(() => {
        expect(productService.createProduct).toHaveBeenCalledWith(
          expect.objectContaining({
            name: 'Out of Stock Item',
            stock_quantity: 0,
          })
        );
      });
    } finally {
      createObjectUrlSpy.mockRestore();
      revokeObjectUrlSpy.mockRestore();
    }
  });

  it('refreshes navbar category dropdown on category updates and resets category file input on Remove Image', async () => {
    const createObjectUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:http://localhost:5173/cat-preview-1');
    const revokeObjectUrlSpy = vi
      .spyOn(URL, 'revokeObjectURL')
      .mockImplementation(() => {});

    try {
      setTokens({ access: 'admin-access', refresh: 'admin-refresh' });
      authService.fetchUserProfile.mockResolvedValueOnce(ADMIN_USER);

      renderAppAt(['/admin/categories']);

      expect(await screen.findByText('2 products')).toBeInTheDocument();
      const navbar = screen.getByRole('navigation', { name: '' });
      expect(within(navbar).queryByRole('link', { name: 'Monitors' })).not.toBeInTheDocument();

      // Dispatching CATEGORIES_UPDATED_EVENT triggers Navbar category refresh without page reload
      categoryService.getCategories.mockResolvedValueOnce([
        ...CATEGORIES,
        {
          id: 3,
          name: 'Monitors',
          slug: 'monitors',
          description: '4K displays',
          is_active: true,
          product_count: 0,
        },
      ]);
      window.dispatchEvent(new CustomEvent(CATEGORIES_UPDATED_EVENT));

      expect(
        await within(navbar).findByRole('link', { name: 'Monitors' })
      ).toBeInTheDocument();

      // CategoryFormModal Remove Image resets file input value and restores preview when re-selected
      fireEvent.click(screen.getByRole('button', { name: /\+ add category/i }));

      const catDialog = screen.getByRole('dialog');
      expect(catDialog).toHaveClass('nexacart-admin-modal');
      const catDialogBox = catDialog.querySelector('.modal-dialog');
      expect(catDialogBox).toHaveClass('modal-dialog-scrollable');
      const catFormContent = catDialogBox.querySelector('form.modal-content');
      expect(catFormContent).not.toBeNull();
      expect(catFormContent.querySelector(':scope > .modal-body')).not.toBeNull();
      expect(catFormContent.querySelector(':scope > .modal-footer')).not.toBeNull();
      fireEvent.change(screen.getByLabelText(/category name/i), {
        target: { value: 'Monitors' },
      });

      const catFile = new File(['pngbytes'], 'monitor.png', { type: 'image/png' });
      const catFileInput = screen.getByLabelText(/category image/i);
      fireEvent.change(catFileInput, { target: { files: [catFile] } });

      expect(await screen.findByAltText('Monitors')).toHaveAttribute(
        'src',
        'blob:http://localhost:5173/cat-preview-1'
      );

      fireEvent.click(screen.getByRole('button', { name: /remove image/i }));
      expect(screen.queryByAltText('Monitors')).not.toBeInTheDocument();
      expect(catFileInput.value).toBe('');

      fireEvent.change(catFileInput, { target: { files: [catFile] } });
      expect(await screen.findByAltText('Monitors')).toHaveAttribute(
        'src',
        'blob:http://localhost:5173/cat-preview-1'
      );
    } finally {
      createObjectUrlSpy.mockRestore();
      revokeObjectUrlSpy.mockRestore();
    }
  });

  it('toggles the mobile admin sidebar navigation drawer and closes it on link click', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route element={<AdminLayout />}>
            <Route path="/admin" element={<div>Admin Overview Body</div>} />
            <Route path="/admin/products" element={<div>Admin Products Body</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    const toggleButton = screen.getByRole('button', { name: /toggle admin menu/i });
    const navPanel = container.querySelector('#adminSidebarNavPanel');

    expect(toggleButton).toHaveAttribute('aria-expanded', 'false');
    expect(navPanel).not.toHaveClass('show');
    expect(screen.getByRole('link', { name: /return to storefront/i })).toHaveAttribute('href', '/');

    fireEvent.click(toggleButton);
    expect(toggleButton).toHaveAttribute('aria-expanded', 'true');
    expect(navPanel).toHaveClass('show');

    fireEvent.click(screen.getByRole('link', { name: /products/i }));
    expect(toggleButton).toHaveAttribute('aria-expanded', 'false');
    expect(navPanel).not.toHaveClass('show');
  });
});
