import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import * as addressService from '../services/addressService';
import * as authService from '../services/authService';
import * as cartService from '../services/cartService';
import * as categoryService from '../services/categoryService';
import * as chatbotService from '../services/chatbotService';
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

vi.mock('../services/categoryService', () => ({
  getCategories: vi.fn(),
}));

vi.mock('../services/productService', () => ({
  getProducts: vi.fn(),
  getProductById: vi.fn(),
}));

vi.mock('../services/chatbotService', () => ({
  CHAT_REQUEST_TIMEOUT_MS: 60000,
  sendChatMessage: vi.fn(),
  getConversations: vi.fn(),
  getConversationById: vi.fn(),
  deleteConversation: vi.fn(),
}));

const CUSTOMER = {
  id: 2,
  username: 'alice',
  email: 'alice@example.com',
  is_staff: false,
  is_superuser: false,
};

const PRODUCT_S24 = {
  id: 10,
  name: 'Samsung Galaxy S24',
  brand: 'Samsung',
  price: '79999.00',
  original_price: '84999.00',
  image: null,
  stock_quantity: 5,
  is_active: true,
  description: 'Compact flagship smartphone.',
  category: { id: 1, name: 'Smartphones', slug: 'smartphones' },
  specifications: { battery: '4000 mAh' },
  warranty: '1 Year',
  compatibility: '5G',
  usage_instructions: 'Use 25W adapter.',
};

const PRODUCT_PIXEL = {
  id: 20,
  name: 'Google Pixel 9',
  brand: 'Google',
  price: '74999.00',
  original_price: null,
  image: '/media/products/pixel9.png',
  stock_quantity: 0,
  is_active: true,
  description: 'AI-first smartphone.',
  category: { id: 1, name: 'Smartphones', slug: 'smartphones' },
  specifications: { charging: '27W' },
  warranty: '1 Year',
  compatibility: '5G',
  usage_instructions: 'Use USB-PD charger.',
};

const PRODUCT_UNRELATED = {
  id: 30,
  name: 'Dell XPS 15',
  brand: 'Dell',
  price: '149999.00',
  original_price: null,
  image: null,
  stock_quantity: 4,
  is_active: true,
  description: 'Creator laptop.',
  category: { id: 2, name: 'Laptops', slug: 'laptops' },
};

const EXISTING_CONVERSATIONS = [
  {
    id: 101,
    product: 10,
    product_name: 'Samsung Galaxy S24',
    title: 'Battery capacity?',
    is_active: true,
    message_count: 2,
    created_at: '2026-12-14T09:00:00Z',
    updated_at: '2026-12-14T09:05:00Z',
  },
  {
    id: 102,
    product: null,
    product_name: null,
    title: 'General warranty policy',
    is_active: true,
    message_count: 2,
    created_at: '2026-12-14T08:00:00Z',
    updated_at: '2026-12-14T08:05:00Z',
  },
];

function renderAppAt(initialEntries = ['/assistant']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <App />
    </MemoryRouter>
  );
}

describe('Phase 7.5.2 AI Assistant Frontend Integration', () => {
  beforeEach(() => {
    clearAuthStorage();
    vi.clearAllMocks();
    categoryService.getCategories.mockResolvedValue([]);
    productService.getProducts.mockResolvedValue([]);
    productService.getProductById.mockResolvedValue(PRODUCT_S24);
    addressService.getAddresses.mockResolvedValue([]);
    cartService.getCart.mockResolvedValue({
      id: 1,
      items: [],
      total_items: 0,
      subtotal: '0.00',
      total: '0.00',
    });
    chatbotService.getConversations.mockResolvedValue([]);
  });

  it('redirects unauthenticated users from /assistant to login', async () => {
    renderAppAt(['/assistant']);
    expect(await screen.findByRole('heading', { name: /sign in/i })).toBeInTheDocument();
  });

  it('supports general conversation creation, follow-up continuation, keyboard shortcuts, and source rendering', async () => {
    setTokens({ access: 'alice-access', refresh: 'alice-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(CUSTOMER);

    renderAppAt(['/assistant']);

    expect(
      await screen.findByRole('heading', { name: /product knowledge assistant/i })
    ).toBeInTheDocument();
    expect(await screen.findByText(/no conversations yet/i)).toBeInTheDocument();

    const input = screen.getByLabelText(/ask a product question/i);

    // Shift+Enter does NOT submit
    fireEvent.change(input, { target: { value: 'Line 1' } });
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
    expect(chatbotService.sendChatMessage).not.toHaveBeenCalled();

    // First message starts a new general conversation via Enter
    chatbotService.sendChatMessage.mockResolvedValueOnce({
      conversation_id: 50,
      answer: 'Samsung Galaxy S24 has a 4000 mAh battery.',
      sources: [
        {
          product_id: 10,
          product_name: 'Samsung Galaxy S24',
          document_id: 7,
          document_title: 'S24 Manual PDF',
          page_number: 2,
          chunk_index: 0,
        },
        {
          product_id: 10,
          product_name: 'Samsung Galaxy S24',
          document_id: 8,
          document_title: 'S24 TXT Notes',
          chunk_index: 1,
        },
      ],
      has_context: true,
    });
    chatbotService.getConversations.mockResolvedValueOnce([
      {
        id: 50,
        product: null,
        product_name: null,
        title: 'What is the Galaxy S24 battery?',
        is_active: true,
        message_count: 2,
        updated_at: '2026-12-14T10:00:00Z',
      },
    ]);

    fireEvent.change(input, { target: { value: 'What is the Galaxy S24 battery?' } });
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: false });

    await waitFor(() => {
      expect(chatbotService.sendChatMessage).toHaveBeenCalledWith({
        message: 'What is the Galaxy S24 battery?',
        conversationId: null,
        productId: null,
      });
    });

    expect(
      await screen.findByText('Samsung Galaxy S24 has a 4000 mAh battery.')
    ).toBeInTheDocument();

    // Document source cards remain hidden from customers while product card appears once (deduplicated)
    const chatLog = screen.getByLabelText('Chat messages');
    expect(within(chatLog).queryByText(/S24 Manual PDF/)).not.toBeInTheDocument();
    expect(within(chatLog).queryByText('Page 2')).not.toBeInTheDocument();
    expect(within(chatLog).queryByText(/S24 TXT Notes/)).not.toBeInTheDocument();

    expect(await within(chatLog).findByText('Related Product')).toBeInTheDocument();
    expect(within(chatLog).getAllByText('Samsung Galaxy S24')).toHaveLength(1);
    expect(within(chatLog).getAllByText('Samsung').length).toBeGreaterThanOrEqual(1);
    expect(within(chatLog).getByText('Smartphones')).toBeInTheDocument();
    expect(within(chatLog).getByText(/79,999/)).toBeInTheDocument();
    expect(within(chatLog).getByText('In Stock')).toBeInTheDocument();
    expect(within(chatLog).getByRole('link', { name: /view product/i })).toHaveAttribute(
      'href',
      '/products/10'
    );

    // Second message continues conversation_id=50 without productId
    chatbotService.sendChatMessage.mockResolvedValueOnce({
      conversation_id: 50,
      answer: 'It supports 25W wired charging.',
      sources: [],
      has_context: true,
    });
    chatbotService.getConversations.mockResolvedValueOnce([]);

    fireEvent.change(input, { target: { value: 'How fast does it charge?' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));

    await waitFor(() => {
      expect(chatbotService.sendChatMessage).toHaveBeenLastCalledWith({
        message: 'How fast does it charge?',
        conversationId: 50,
        productId: null,
      });
    });
    expect(
      await screen.findByText('It supports 25W wired charging.')
    ).toBeInTheDocument();
    // Follow-up without retrieved product metadata does not attach a product card
    expect(within(chatLog).getAllByText('Samsung Galaxy S24')).toHaveLength(1);
  });

  it('navigates from ProductDetailPage with ?product= context, creates product-scoped chat, and resets via New Chat', async () => {
    setTokens({ access: 'alice-access', refresh: 'alice-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(CUSTOMER);

    renderAppAt(['/products/10']);

    const askAiLink = await screen.findByRole('link', {
      name: /ask ai about product knowledge/i,
    });
    expect(askAiLink).toHaveAttribute('href', '/assistant?product=10');

    fireEvent.click(askAiLink);

    expect(
      await screen.findByText('Product-Scoped Conversation')
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /ask about samsung galaxy s24/i })
    ).toBeInTheDocument();
    expect(productService.getProductById).toHaveBeenCalledWith('10');
    const callsBeforeSendingMessage = productService.getProductById.mock.calls.length;

    // First message sends productId=10
    chatbotService.sendChatMessage.mockResolvedValueOnce({
      conversation_id: 77,
      answer: '1-year manufacturer warranty.',
      sources: [
        {
          product_id: 10,
          product_name: 'Samsung Galaxy S24',
          document_id: 9,
          document_title: 'Warranty Card',
          page_number: 1,
          chunk_index: 0,
        },
      ],
      has_context: true,
    });
    chatbotService.getConversations.mockResolvedValueOnce([]);

    const input = screen.getByLabelText(/ask a product question/i);
    fireEvent.change(input, { target: { value: 'What is the warranty?' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));

    await waitFor(() => {
      expect(chatbotService.sendChatMessage).toHaveBeenCalledWith({
        message: 'What is the warranty?',
        conversationId: null,
        productId: 10,
      });
    });
    expect(await screen.findByText('1-year manufacturer warranty.')).toBeInTheDocument();

    // Product-specific conversation reuses already-loaded urlProduct without extra API calls
    const chatLog = screen.getByLabelText('Chat messages');
    expect(within(chatLog).getByText('Related Product')).toBeInTheDocument();
    expect(within(chatLog).getByText('Samsung Galaxy S24')).toBeInTheDocument();
    expect(within(chatLog).getByRole('link', { name: /view product/i })).toHaveAttribute(
      'href',
      '/products/10'
    );
    expect(within(chatLog).queryByText(/Warranty Card/)).not.toBeInTheDocument();
    expect(productService.getProductById).toHaveBeenCalledTimes(
      callsBeforeSendingMessage
    );

    // Second message uses conversationId=77 and omits productId
    chatbotService.sendChatMessage.mockResolvedValueOnce({
      conversation_id: 77,
      answer: 'Covers manufacturing defects.',
      sources: [],
      has_context: true,
    });
    chatbotService.getConversations.mockResolvedValueOnce([]);

    fireEvent.change(input, { target: { value: 'What does it cover?' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));

    await waitFor(() => {
      expect(chatbotService.sendChatMessage).toHaveBeenLastCalledWith({
        message: 'What does it cover?',
        conversationId: 77,
        productId: null,
      });
    });

    // Clicking New Chat clears product context and active conversation
    fireEvent.click(screen.getByRole('button', { name: /\+ new chat/i }));
    expect(screen.queryByText('Product-Scoped Conversation')).not.toBeInTheDocument();
    expect(screen.queryByText('1-year manufacturer warranty.')).not.toBeInTheDocument();
  });

  it('retrieves existing conversation history and supports confirmation-guarded deletion', async () => {
    setTokens({ access: 'alice-access', refresh: 'alice-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(CUSTOMER);
    chatbotService.getConversations.mockResolvedValueOnce(EXISTING_CONVERSATIONS);
    chatbotService.getConversationById.mockResolvedValueOnce({
      ...EXISTING_CONVERSATIONS[0],
      messages: [
        {
          id: 1,
          role: 'USER',
          content: 'Battery capacity?',
          sources: [],
          created_at: '2026-12-14T09:00:00Z',
        },
        {
          id: 2,
          role: 'ASSISTANT',
          content: 'It includes a 4000 mAh battery.',
          sources: [
            {
              product_id: 10,
              product_name: 'Samsung Galaxy S24',
              document_id: 1,
              document_title: 'Specs PDF',
              page_number: 3,
              chunk_index: 0,
            },
          ],
          created_at: '2026-12-14T09:00:05Z',
        },
      ],
    });

    renderAppAt(['/assistant']);

    const sidebar = await screen.findByRole('complementary', {
      name: /conversation history/i,
    });
    expect(await within(sidebar).findByText('Battery capacity?')).toBeInTheDocument();
    expect(within(sidebar).getByText('General warranty policy')).toBeInTheDocument();

    fireEvent.click(within(sidebar).getByText('Battery capacity?'));

    expect(
      await screen.findByText('It includes a 4000 mAh battery.')
    ).toBeInTheDocument();
    const chatLog = screen.getByLabelText('Chat messages');
    expect(within(chatLog).queryByText('Page 3')).not.toBeInTheDocument();
    expect(within(chatLog).queryByText(/Specs PDF/)).not.toBeInTheDocument();
    expect(await within(chatLog).findByText('Samsung Galaxy S24')).toBeInTheDocument();
    expect(chatbotService.getConversationById).toHaveBeenCalledWith(101);

    // Delete requires confirmation first
    fireEvent.click(
      within(sidebar).getByRole('button', {
        name: /delete conversation battery capacity\?/i,
      })
    );
    expect(chatbotService.deleteConversation).not.toHaveBeenCalled();

    chatbotService.deleteConversation.mockResolvedValueOnce();
    fireEvent.click(within(sidebar).getByRole('button', { name: /confirm delete/i }));

    await waitFor(() => {
      expect(chatbotService.deleteConversation).toHaveBeenCalledWith(101);
    });
    expect(within(sidebar).queryByText('Battery capacity?')).not.toBeInTheDocument();
    // Active messages cleared because the active conversation was deleted
    expect(
      screen.queryByText('It includes a 4000 mAh battery.')
    ).not.toBeInTheDocument();
  });

  it('prevents duplicate submissions during loading and handles 429, 503, and timeout errors with retry', async () => {
    setTokens({ access: 'alice-access', refresh: 'alice-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(CUSTOMER);

    renderAppAt(['/assistant']);
    expect(
      await screen.findByRole('heading', { name: /product knowledge assistant/i })
    ).toBeInTheDocument();

    // Pending request blocks duplicate submissions and renders typing indicator
    let resolvePending;
    chatbotService.sendChatMessage.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePending = resolve;
        })
    );

    const input = screen.getByLabelText(/ask a product question/i);
    fireEvent.change(input, { target: { value: 'Check warranty' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));

    expect(await screen.findByText(/searching product documentation/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sending/i })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /sending/i }));
    expect(chatbotService.sendChatMessage).toHaveBeenCalledTimes(1);

    // Complete first request with 429 error via reject? Easier: resolve first, then test 429/503/timeout cleanly
    chatbotService.getConversations.mockResolvedValueOnce([]);
    resolvePending({
      conversation_id: 90,
      answer: '1-year warranty.',
      sources: [],
      has_context: true,
    });
    expect(await screen.findByText('1-year warranty.')).toBeInTheDocument();

    // 429 Rate Limit -> Retry recovers
    chatbotService.sendChatMessage.mockRejectedValueOnce({
      isNormalizedApiError: true,
      status: 429,
      message: 'The AI assistant is currently busy (rate limit exceeded). Please try again shortly.',
    });
    fireEvent.change(input, { target: { value: 'Is charger included?' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/rate limit exceeded/i);
    // Unsaved question restored cleanly in input
    expect(input).toHaveValue('Is charger included?');

    // Retry fails with 503, then retry succeeds
    chatbotService.sendChatMessage.mockRejectedValueOnce({
      isNormalizedApiError: true,
      status: 503,
      message: 'The AI assistant is temporarily unavailable.',
    });
    fireEvent.click(screen.getByRole('button', { name: /^retry$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/temporarily unavailable/i);

    // Timeout error test
    chatbotService.sendChatMessage.mockRejectedValueOnce({
      isNormalizedApiError: true,
      status: null,
      message: 'timeout of 60000ms exceeded',
      originalError: { code: 'ECONNABORTED' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^retry$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/request timed out/i);

    // Final retry succeeds
    chatbotService.sendChatMessage.mockResolvedValueOnce({
      conversation_id: 90,
      answer: 'USB-C cable is included.',
      sources: [],
      has_context: true,
    });
    chatbotService.getConversations.mockResolvedValueOnce([]);
    fireEvent.click(screen.getByRole('button', { name: /^retry$/i }));
    expect(await screen.findByText('USB-C cable is included.')).toBeInTheDocument();
  });

  it('handles HTTP 504 gateway timeout with retry recovery', async () => {
    setTokens({ access: 'alice-access', refresh: 'alice-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(CUSTOMER);

    renderAppAt(['/assistant']);
    const input = await screen.findByLabelText(/ask a product question/i);

    chatbotService.sendChatMessage.mockRejectedValueOnce({
      isNormalizedApiError: true,
      status: 504,
      message: 'The AI assistant timed out while generating a response. Please try again.',
    });

    fireEvent.change(input, { target: { value: 'What is the battery capacity?' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /timed out while generating a response/i
    );
    expect(input).toHaveValue('What is the battery capacity?');

    chatbotService.sendChatMessage.mockResolvedValueOnce({
      conversation_id: 95,
      answer: 'Battery capacity is 4000 mAh.',
      sources: [],
      has_context: true,
    });
    chatbotService.getConversations.mockResolvedValueOnce([]);

    fireEvent.click(screen.getByRole('button', { name: /^retry$/i }));
    expect(await screen.findByText('Battery capacity is 4000 mAh.')).toBeInTheDocument();
    expect(chatbotService.sendChatMessage).toHaveBeenCalledTimes(2);
  });

  it('handles HTTP 400 validation error without retry and preserves user input', async () => {
    setTokens({ access: 'alice-access', refresh: 'alice-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(CUSTOMER);

    renderAppAt(['/assistant']);
    const input = await screen.findByLabelText(/ask a product question/i);

    chatbotService.sendChatMessage.mockRejectedValueOnce({
      isNormalizedApiError: true,
      status: 400,
      message: 'Selected product is unavailable for chat.',
    });

    fireEvent.change(input, { target: { value: 'Does it support Wi-Fi 7?' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Selected product is unavailable for chat.'
    );
    expect(input).toHaveValue('Does it support Wi-Fi 7?');
    expect(screen.queryByRole('button', { name: /^retry$/i })).not.toBeInTheDocument();
    expect(chatbotService.sendChatMessage).toHaveBeenCalledTimes(1);
  });

  it('handles HTTP 404 conversation error, clears active conversation ID, and allows starting a new conversation', async () => {
    setTokens({ access: 'alice-access', refresh: 'alice-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(CUSTOMER);
    chatbotService.getConversations.mockResolvedValueOnce(EXISTING_CONVERSATIONS);
    chatbotService.getConversationById.mockResolvedValueOnce({
      ...EXISTING_CONVERSATIONS[0],
      messages: [
        {
          id: 1,
          role: 'USER',
          content: 'Battery capacity?',
          sources: [],
          created_at: '2026-12-14T09:00:00Z',
        },
        {
          id: 2,
          role: 'ASSISTANT',
          content: 'It includes a 4000 mAh battery.',
          sources: [],
          created_at: '2026-12-14T09:00:05Z',
        },
      ],
    });

    renderAppAt(['/assistant']);

    const sidebar = await screen.findByRole('complementary', {
      name: /conversation history/i,
    });
    fireEvent.click(await within(sidebar).findByText('Battery capacity?'));
    expect(await screen.findByText('It includes a 4000 mAh battery.')).toBeInTheDocument();
    expect(screen.getByText('Product-Scoped Conversation')).toBeInTheDocument();

    // Continuing deleted/missing conversation returns 404
    chatbotService.sendChatMessage.mockRejectedValueOnce({
      isNormalizedApiError: true,
      status: 404,
      message: 'Not found.',
    });
    const input = screen.getByLabelText(/ask a product question/i);
    fireEvent.change(input, { target: { value: 'How fast does it charge?' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /conversation could not be found or has been deleted/i
    );
    expect(screen.queryByRole('button', { name: /^retry$/i })).not.toBeInTheDocument();
    expect(screen.queryByText('Product-Scoped Conversation')).not.toBeInTheDocument();
    expect(input).toHaveValue('How fast does it charge?');

    // Submitting next starts a fresh general conversation with conversationId=null
    chatbotService.sendChatMessage.mockResolvedValueOnce({
      conversation_id: 200,
      answer: 'Started a fresh conversation.',
      sources: [],
      has_context: true,
    });
    chatbotService.getConversations.mockResolvedValueOnce([]);
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));

    await waitFor(() => {
      expect(chatbotService.sendChatMessage).toHaveBeenLastCalledWith({
        message: 'How fast does it charge?',
        conversationId: null,
        productId: null,
      });
    });
    expect(await screen.findByText('Started a fresh conversation.')).toBeInTheDocument();
  });

  it('displays no-context fallback answer cleanly without rendering an empty Sources section', async () => {
    setTokens({ access: 'alice-access', refresh: 'alice-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(CUSTOMER);

    renderAppAt(['/assistant']);
    const input = await screen.findByLabelText(/ask a product question/i);

    chatbotService.sendChatMessage.mockResolvedValueOnce({
      conversation_id: 60,
      answer: 'This information is not available in the current product documentation.',
      sources: [],
      has_context: false,
    });
    chatbotService.getConversations.mockResolvedValueOnce([]);

    fireEvent.change(input, { target: { value: 'Does it support satellite TV?' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));

    expect(
      await screen.findByText(
        'This information is not available in the current product documentation.'
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/^sources$/i)).not.toBeInTheDocument();
  });

  it('displays error for invalid or unavailable ?product= query and prevents silent general submission', async () => {
    setTokens({ access: 'alice-access', refresh: 'alice-refresh' });
    authService.fetchUserProfile.mockResolvedValue(CUSTOMER);

    // 1. Invalid non-numeric ?product=abc
    renderAppAt(['/assistant?product=abc']);

    expect(
      await screen.findByText('Invalid product identifier in URL.')
    ).toBeInTheDocument();
    expect(productService.getProductById).not.toHaveBeenCalled();

    const inputInvalid = screen.getByLabelText(/ask a product question/i);
    expect(inputInvalid).toBeDisabled();
    expect(screen.getByRole('button', { name: /^send$/i })).toBeDisabled();
    fireEvent.submit(inputInvalid.closest('form'));
    expect(chatbotService.sendChatMessage).not.toHaveBeenCalled();

    // Explicit switch clears invalid product parameter and unlocks general chat
    fireEvent.click(screen.getByRole('button', { name: /switch to general chat/i }));
    expect(screen.queryByText('Invalid product identifier in URL.')).not.toBeInTheDocument();
    expect(inputInvalid).not.toBeDisabled();

    // 2. Numeric but unavailable ?product=999 (404)
    cleanup();
    productService.getProductById.mockRejectedValueOnce({
      isNormalizedApiError: true,
      status: 404,
      message: 'Not found.',
    });
    renderAppAt(['/assistant?product=999']);

    expect(
      await screen.findByText('Selected product was not found or is currently unavailable.')
    ).toBeInTheDocument();
    const secondInput = screen.getByLabelText(/ask a product question/i);
    expect(secondInput).toBeDisabled();
    fireEvent.submit(secondInput.closest('form'));
    expect(chatbotService.sendChatMessage).not.toHaveBeenCalled();
  });

  it('supports welcome suggestion chips without auto-sending, character counter, and mobile history toggle', async () => {
    setTokens({ access: 'alice-access', refresh: 'alice-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(CUSTOMER);
    chatbotService.getConversations.mockResolvedValueOnce(EXISTING_CONVERSATIONS);

    renderAppAt(['/assistant?product=10']);

    const input = await screen.findByLabelText(/ask a product question/i);
    expect(
      await screen.findByRole('heading', { name: /ask about samsung galaxy s24/i })
    ).toBeInTheDocument();

    // Character limit counter initialized at 0 / 2000 and maxLength preserved
    expect(screen.getByText('0 / 2000')).toBeInTheDocument();
    expect(input).toHaveAttribute('maxLength', '2000');

    // Product-specific suggestion chip populates composer without firing API calls
    const suggestionBtn = screen.getByRole('button', {
      name: /what are the key specifications of samsung galaxy s24\?/i,
    });
    fireEvent.click(suggestionBtn);
    expect(chatbotService.sendChatMessage).not.toHaveBeenCalled();
    expect(input).toHaveValue(
      'What are the key specifications of Samsung Galaxy S24?'
    );
    expect(screen.getByText('54 / 2000')).toBeInTheDocument();

    // Mobile sidebar History toggle switches aria-expanded
    const sidebar = screen.getByRole('complementary', { name: /conversation history/i });
    const historyToggle = within(sidebar).getByRole('button', { name: /history/i });
    expect(historyToggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(historyToggle);
    expect(historyToggle).toHaveAttribute('aria-expanded', 'true');
  });

  it('renders deduplicated responsive product cards for multiple matched products, supports image fallback, ignores unrelated items, and navigates to product details', async () => {
    setTokens({ access: 'alice-access', refresh: 'alice-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(CUSTOMER);
    productService.getProductById.mockImplementation(async (productId) => {
      if (Number(productId) === 10) return PRODUCT_S24;
      if (Number(productId) === 20) return PRODUCT_PIXEL;
      if (Number(productId) === 30) return PRODUCT_UNRELATED;
      throw { status: 404, message: 'Not found' };
    });

    renderAppAt(['/assistant']);
    const input = await screen.findByLabelText(/ask a product question/i);

    chatbotService.sendChatMessage.mockResolvedValueOnce({
      conversation_id: 88,
      answer: 'Samsung Galaxy S24 charges at 25W and Google Pixel 9 charges at 27W.',
      sources: [
        {
          product_id: 10,
          product_name: 'Samsung Galaxy S24',
          document_id: 1,
          document_title: 'S24 Spec',
          page_number: 1,
          chunk_index: 0,
        },
        {
          product_id: 20,
          product_name: 'Google Pixel 9',
          document_id: 2,
          document_title: 'Pixel Guide',
          page_number: 4,
          chunk_index: 1,
        },
        {
          product_id: 10,
          product_name: 'Samsung Galaxy S24',
          document_id: 3,
          document_title: 'S24 FAQ',
          page_number: 2,
          chunk_index: 0,
        },
      ],
      has_context: true,
    });
    chatbotService.getConversations.mockResolvedValueOnce([]);

    fireEvent.change(input, { target: { value: 'Compare S24 and Pixel 9 charging' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));

    expect(
      await screen.findByText(
        'Samsung Galaxy S24 charges at 25W and Google Pixel 9 charges at 27W.'
      )
    ).toBeInTheDocument();

    const chatLog = screen.getByLabelText('Chat messages');
    expect(await within(chatLog).findByText('Related Products')).toBeInTheDocument();
    expect(within(chatLog).getAllByText('Samsung Galaxy S24')).toHaveLength(1);
    expect(within(chatLog).getAllByText('Google Pixel 9')).toHaveLength(1);
    expect(within(chatLog).queryByText('Dell XPS 15')).not.toBeInTheDocument();
    expect(within(chatLog).queryByText('Page 4')).not.toBeInTheDocument();

    // Stock status & pricing
    expect(within(chatLog).getByText('In Stock')).toBeInTheDocument();
    expect(within(chatLog).getByText('Out of Stock')).toBeInTheDocument();
    expect(within(chatLog).getByText(/74,999/)).toBeInTheDocument();

    // Image fallback on missing image (S24) and broken image error recovery (Pixel 9)
    expect(
      within(chatLog).getByRole('img', { name: 'Samsung Galaxy S24' })
    ).toHaveClass('nexacart-media-fallback');
    const pixelImg = within(chatLog).getByRole('img', { name: 'Google Pixel 9' });
    expect(pixelImg.tagName).toBe('IMG');
    fireEvent.error(pixelImg);
    expect(
      within(chatLog).getByRole('img', { name: 'Google Pixel 9' })
    ).toHaveClass('nexacart-media-fallback');

    // Navigate using View Product button to Pixel 9 product detail page
    const viewButtons = within(chatLog).getAllByRole('link', { name: /view product/i });
    expect(viewButtons).toHaveLength(2);
    expect(viewButtons[0]).toHaveAttribute('href', '/products/10');
    expect(viewButtons[1]).toHaveAttribute('href', '/products/20');

    fireEvent.click(viewButtons[1]);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Google Pixel 9' })
    ).toBeInTheDocument();
  });
});
