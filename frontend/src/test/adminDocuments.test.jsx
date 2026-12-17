import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import * as addressService from '../services/addressService';
import * as authService from '../services/authService';
import * as cartService from '../services/cartService';
import * as categoryService from '../services/categoryService';
import * as chatbotService from '../services/chatbotService';
import * as documentService from '../services/documentService';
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

vi.mock('../services/chatbotService', () => ({
  sendChatMessage: vi.fn(),
  getConversations: vi.fn(),
  getConversationById: vi.fn(),
  deleteConversation: vi.fn(),
}));

vi.mock('../services/documentService', () => ({
  getDocuments: vi.fn(),
  getDocumentById: vi.fn(),
  uploadDocument: vi.fn(),
  indexDocument: vi.fn(),
  reindexDocument: vi.fn(),
  getDocumentIndexStatus: vi.fn(),
  deleteDocument: vi.fn(),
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

const PRODUCTS = [
  {
    id: 4,
    name: 'ASUS Vivobook 16',
    brand: 'ASUS',
    price: '54999.00',
    is_active: true,
    category: { id: 1, name: 'Laptops' },
  },
  {
    id: 5,
    name: 'Samsung Galaxy S23',
    brand: 'Samsung',
    price: '69999.00',
    is_active: true,
    category: { id: 2, name: 'Phones' },
  },
];

const SAMPLE_DOCUMENTS = [
  {
    id: 101,
    product: 4,
    product_name: 'ASUS Vivobook 16',
    title: 'ASUS User Manual',
    description: 'Hardware overview and battery care.',
    file_name: 'asus_manual.pdf',
    file_type: 'PDF',
    page_count: 14,
    status: 'COMPLETED',
    error_message: '',
    indexing_status: 'PENDING',
    indexed_at: null,
    indexing_error: '',
    uploaded_by: 1,
    uploaded_by_username: 'storeadmin',
    created_at: '2026-12-10T10:00:00Z',
    updated_at: '2026-12-10T10:00:00Z',
  },
  {
    id: 102,
    product: 5,
    product_name: 'Samsung Galaxy S23',
    title: 'S23 Warranty Terms',
    description: 'Manufacturer warranty details.',
    file_name: 's23_warranty.txt',
    file_type: 'TXT',
    page_count: null,
    status: 'COMPLETED',
    error_message: '',
    indexing_status: 'FAILED',
    indexed_at: null,
    indexing_error: 'ChromaDB collection temporarily locked.',
    uploaded_by: 1,
    uploaded_by_username: 'storeadmin',
    created_at: '2026-12-11T12:30:00Z',
    updated_at: '2026-12-11T12:31:00Z',
  },
  {
    id: 103,
    product: 4,
    product_name: 'ASUS Vivobook 16',
    title: 'Corrupted Spec Sheet',
    description: '',
    file_name: 'bad_scan.pdf',
    file_type: 'PDF',
    page_count: 1,
    status: 'FAILED',
    error_message: 'Scanned PDF contains no extractable text.',
    indexing_status: 'PENDING',
    indexed_at: null,
    indexing_error: '',
    uploaded_by: 1,
    uploaded_by_username: 'storeadmin',
    created_at: '2026-12-12T08:15:00Z',
    updated_at: '2026-12-12T08:15:00Z',
  },
];

function renderAppAt(initialEntries) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <App />
    </MemoryRouter>
  );
}

describe('Phase 7.5.3 Admin Document Management', () => {
  beforeEach(() => {
    clearAuthStorage();
    vi.clearAllMocks();

    categoryService.getCategories.mockResolvedValue([]);
    productService.getProducts.mockResolvedValue(PRODUCTS);
    cartService.getCart.mockResolvedValue({
      id: 1,
      items: [],
      total_items: 0,
      subtotal: '0.00',
      total: '0.00',
    });
    addressService.getAddresses.mockResolvedValue([]);
    orderService.getOrders.mockResolvedValue([]);
    chatbotService.getConversations.mockResolvedValue([]);

    documentService.getDocuments.mockResolvedValue(SAMPLE_DOCUMENTS);
    documentService.getDocumentById.mockResolvedValue({
      ...SAMPLE_DOCUMENTS[0],
      extracted_text: '--- Page 1 ---\nBattery capacity is 42Wh.',
    });
  });

  it('enforces admin-only access on /admin/documents for unauthenticated and customer users', async () => {
    renderAppAt(['/admin/documents']);
    expect(await screen.findByRole('heading', { name: /sign in/i })).toBeInTheDocument();
    expect(documentService.getDocuments).not.toHaveBeenCalled();

    setTokens({ access: 'customer-access', refresh: 'customer-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(CUSTOMER_USER);

    renderAppAt(['/admin/documents']);
    expect(
      await screen.findByRole('heading', { name: /discover products/i })
    ).toBeInTheDocument();
    expect(documentService.getDocuments).not.toHaveBeenCalled();
  });

  it('renders document list, handles API load failure with retry, and supports search/filters', async () => {
    setTokens({ access: 'admin-access', refresh: 'admin-refresh' });
    authService.fetchUserProfile.mockResolvedValue(ADMIN_USER);

    documentService.getDocuments.mockRejectedValueOnce({
      status: 500,
      message: 'Failed to load documents.',
    });

    renderAppAt(['/admin/documents']);

    expect(await screen.findByText('Failed to load documents.')).toBeInTheDocument();

    documentService.getDocuments.mockResolvedValueOnce(SAMPLE_DOCUMENTS);
    fireEvent.click(screen.getByRole('button', { name: /^retry$/i }));

    expect(await screen.findByText('ASUS User Manual')).toBeInTheDocument();
    expect(screen.getByText('S23 Warranty Terms')).toBeInTheDocument();
    expect(screen.getByText('Corrupted Spec Sheet')).toBeInTheDocument();

    const adminNav = screen.getByRole('navigation', { name: /admin sections/i });
    expect(within(adminNav).getByRole('link', { name: /^documents$/i })).toBeInTheDocument();

    // Search filters visible rows
    fireEvent.change(screen.getByLabelText(/^search$/i), {
      target: { value: 'Warranty' },
    });
    expect(screen.getByText('S23 Warranty Terms')).toBeInTheDocument();
    expect(screen.queryByText('ASUS User Manual')).not.toBeInTheDocument();

    // Clear filters restores full list
    fireEvent.click(screen.getByRole('button', { name: /clear filters/i }));
    expect(screen.getByText('ASUS User Manual')).toBeInTheDocument();

    // Filter by file type TXT
    fireEvent.change(screen.getByLabelText(/file type/i), {
      target: { value: 'TXT' },
    });
    expect(screen.getByText('S23 Warranty Terms')).toBeInTheDocument();
    expect(screen.queryByText('ASUS User Manual')).not.toBeInTheDocument();
  });

  it('validates upload inputs and uploads a valid document without auto-indexing', async () => {
    setTokens({ access: 'admin-access', refresh: 'admin-refresh' });
    authService.fetchUserProfile.mockResolvedValue(ADMIN_USER);

    let resolveUpload;
    documentService.uploadDocument.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveUpload = resolve;
      })
    );

    renderAppAt(['/admin/documents']);
    expect(await screen.findByText('ASUS User Manual')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /\+ upload document/i }));
    const dialog = await screen.findByRole('dialog');

    // Validation: missing product
    fireEvent.click(within(dialog).getByRole('button', { name: /^upload document$/i }));
    expect(
      within(dialog).getByText(/please select a product/i)
    ).toBeInTheDocument();
    expect(documentService.uploadDocument).not.toHaveBeenCalled();

    // Select product, leave title blank
    fireEvent.change(within(dialog).getByLabelText(/associated product/i), {
      target: { value: '4' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /^upload document$/i }));
    expect(
      within(dialog).getByText(/document title is required/i)
    ).toBeInTheDocument();

    // Unsupported file type rejected immediately
    const badFile = new File(['abc'], 'manual.docx', {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
    fireEvent.change(within(dialog).getByLabelText(/document file/i), {
      target: { files: [badFile] },
    });
    expect(
      within(dialog).getByText(/only \.pdf and \.txt files are allowed/i)
    ).toBeInTheDocument();

    // Valid PDF upload
    const pdfFile = new File(['%PDF-1.4 sample'], 'vivobook_guide.pdf', {
      type: 'application/pdf',
    });
    fireEvent.change(within(dialog).getByLabelText(/document title/i), {
      target: { value: 'Vivobook Setup Guide' },
    });
    fireEvent.change(within(dialog).getByLabelText(/description/i), {
      target: { value: 'Quick start guide' },
    });
    fireEvent.change(within(dialog).getByLabelText(/document file/i), {
      target: { files: [pdfFile] },
    });

    const submitBtn = within(dialog).getByRole('button', {
      name: /^upload document$/i,
    });
    fireEvent.click(submitBtn);
    expect(
      within(dialog).getByRole('button', { name: /uploading & extracting/i })
    ).toBeDisabled();

    resolveUpload({
      id: 205,
      product: 4,
      product_name: 'ASUS Vivobook 16',
      title: 'Vivobook Setup Guide',
      description: 'Quick start guide',
      file_name: 'vivobook_guide.pdf',
      file_type: 'PDF',
      page_count: 5,
      status: 'COMPLETED',
      error_message: '',
      indexing_status: 'PENDING',
      indexed_at: null,
      indexing_error: '',
      created_at: '2026-12-15T01:00:00Z',
    });

    expect(await screen.findByText('Vivobook Setup Guide')).toBeInTheDocument();
    expect(documentService.uploadDocument).toHaveBeenCalledTimes(1);
    expect(documentService.uploadDocument).toHaveBeenCalledWith({
      product: 4,
      title: 'Vivobook Setup Guide',
      description: 'Quick start guide',
      file: pdfFile,
    });
    expect(documentService.indexDocument).not.toHaveBeenCalled();
  });

  it('displays server upload errors cleanly inside the upload modal', async () => {
    setTokens({ access: 'admin-access', refresh: 'admin-refresh' });
    authService.fetchUserProfile.mockResolvedValue(ADMIN_USER);

    documentService.uploadDocument.mockRejectedValueOnce({
      status: 400,
      message: 'file: Invalid PDF file. File content does not match a valid PDF header.',
    });

    renderAppAt(['/admin/documents']);
    expect(await screen.findByText('ASUS User Manual')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /\+ upload document/i }));
    const dialog = await screen.findByRole('dialog');

    const fakePdf = new File(['not-a-pdf'], 'spoof.pdf', { type: 'application/pdf' });
    fireEvent.change(within(dialog).getByLabelText(/associated product/i), {
      target: { value: '4' },
    });
    fireEvent.change(within(dialog).getByLabelText(/document title/i), {
      target: { value: 'Spoofed File' },
    });
    fireEvent.change(within(dialog).getByLabelText(/document file/i), {
      target: { files: [fakePdf] },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /^upload document$/i }));

    expect(
      await within(dialog).findByText(/does not match a valid pdf header/i)
    ).toBeInTheDocument();
  });

  it('supports indexing pending documents, retrying failed indexing, refreshing status, and details preview', async () => {
    setTokens({ access: 'admin-access', refresh: 'admin-refresh' });
    authService.fetchUserProfile.mockResolvedValue(ADMIN_USER);

    documentService.indexDocument.mockResolvedValueOnce({
      id: 101,
      title: 'ASUS User Manual',
      product: 4,
      status: 'COMPLETED',
      indexing_status: 'INDEXED',
      indexed_at: '2026-12-15T01:10:00Z',
      indexing_error: '',
    });
    documentService.getDocumentIndexStatus.mockResolvedValueOnce({
      id: 101,
      title: 'ASUS User Manual',
      product: 4,
      status: 'COMPLETED',
      indexing_status: 'INDEXED',
      indexed_at: '2026-12-15T01:10:00Z',
      indexing_error: '',
    });

    renderAppAt(['/admin/documents']);
    const manualRow = (await screen.findByText('ASUS User Manual')).closest('tr');
    expect(manualRow).not.toBeNull();

    // Failed extraction document has no Index button
    const badRow = screen.getByText('Corrupted Spec Sheet').closest('tr');
    expect(within(badRow).queryByRole('button', { name: /^index$/i })).not.toBeInTheDocument();

    // Pending indexing triggers indexDocument + refresh status
    fireEvent.click(within(manualRow).getByRole('button', { name: /^index$/i }));

    await waitFor(() => {
      expect(documentService.indexDocument).toHaveBeenCalledWith(101);
      expect(documentService.getDocumentIndexStatus).toHaveBeenCalledWith(101);
    });
    expect(await screen.findByRole('status')).toHaveTextContent(/indexed successfully/i);
    expect(within(manualRow).getByText('Indexed')).toBeInTheDocument();

    // Failed indexing triggers reindexDocument ("Retry Indexing")
    documentService.reindexDocument.mockRejectedValueOnce({
      status: 400,
      message: 'Vector store unavailable.',
      data: {
        id: 102,
        status: 'COMPLETED',
        indexing_status: 'FAILED',
        indexing_error: 'Vector store unavailable.',
      },
    });
    const warrantyRow = screen.getByText('S23 Warranty Terms').closest('tr');
    fireEvent.click(within(warrantyRow).getByRole('button', { name: /retry indexing/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Vector store unavailable.');
    expect(documentService.reindexDocument).toHaveBeenCalledWith(102);

    // Retry succeeds next
    documentService.reindexDocument.mockResolvedValueOnce({
      id: 102,
      title: 'S23 Warranty Terms',
      product: 5,
      status: 'COMPLETED',
      indexing_status: 'INDEXED',
      indexed_at: '2026-12-15T01:15:00Z',
      indexing_error: '',
    });
    documentService.getDocumentIndexStatus.mockResolvedValueOnce({
      id: 102,
      title: 'S23 Warranty Terms',
      product: 5,
      status: 'COMPLETED',
      indexing_status: 'INDEXED',
      indexed_at: '2026-12-15T01:15:00Z',
      indexing_error: '',
    });
    fireEvent.click(within(warrantyRow).getByRole('button', { name: /retry indexing/i }));
    await waitFor(() => {
      expect(within(warrantyRow).getByText('Indexed')).toBeInTheDocument();
    });

    // Open details modal to inspect extracted text preview
    fireEvent.click(within(manualRow).getByRole('button', { name: /^details$/i }));
    const detailDialog = await screen.findByRole('dialog');
    expect(
      await within(detailDialog).findByText(/battery capacity is 42wh\./i)
    ).toBeInTheDocument();
    fireEvent.click(within(detailDialog).getAllByRole('button', { name: /^close$/i })[0]);
  });

  it('requires confirmation before deleting a document and handles deletion failures', async () => {
    setTokens({ access: 'admin-access', refresh: 'admin-refresh' });
    authService.fetchUserProfile.mockResolvedValue(ADMIN_USER);

    documentService.deleteDocument.mockRejectedValueOnce({
      status: 500,
      message: 'Failed to delete vector chunks.',
    });

    renderAppAt(['/admin/documents']);
    const manualRow = (await screen.findByText('ASUS User Manual')).closest('tr');

    fireEvent.click(within(manualRow).getByRole('button', { name: /^delete$/i }));
    const confirmDialog = await screen.findByRole('alertdialog');
    expect(
      within(confirmDialog).getByText(/confirm document deletion: asus user manual/i)
    ).toBeInTheDocument();

    fireEvent.click(within(confirmDialog).getByRole('button', { name: /confirm delete/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to delete vector chunks.');
    expect(screen.getByText('ASUS User Manual')).toBeInTheDocument();

    // Retry delete succeeds and removes row
    documentService.deleteDocument.mockResolvedValueOnce(undefined);
    fireEvent.click(within(manualRow).getByRole('button', { name: /^delete$/i }));
    const confirmDialogRetry = await screen.findByRole('alertdialog');
    fireEvent.click(within(confirmDialogRetry).getByRole('button', { name: /confirm delete/i }));

    await waitFor(() => {
      expect(documentService.deleteDocument).toHaveBeenCalledWith(101);
      expect(screen.queryByText('ASUS User Manual')).not.toBeInTheDocument();
    });
  });
});
