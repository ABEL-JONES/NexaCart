import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../services/api';
import {
  CHAT_REQUEST_TIMEOUT_MS,
  deleteConversation,
  getConversationById,
  getConversations,
  sendChatMessage,
} from '../services/chatbotService';
import { ENDPOINTS } from '../services/endpoints';

vi.mock('../services/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
  },
}));

describe('chatbotService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sends new general conversation payload without conversation_id or product_id', async () => {
    api.post.mockResolvedValueOnce({
      data: { conversation_id: 1, answer: 'Reply', sources: [], has_context: true },
    });

    const result = await sendChatMessage({ message: '  Which laptops do you have?  ' });

    expect(api.post).toHaveBeenCalledWith(
      ENDPOINTS.CHATBOT.CHAT,
      { message: 'Which laptops do you have?' },
      { timeout: CHAT_REQUEST_TIMEOUT_MS }
    );
    expect(CHAT_REQUEST_TIMEOUT_MS).toBe(60000);
    expect(result.conversation_id).toBe(1);
  });

  it('sends product_id only when creating a new product-scoped conversation', async () => {
    api.post.mockResolvedValueOnce({
      data: { conversation_id: 2, answer: '4000 mAh', sources: [], has_context: true },
    });

    await sendChatMessage({ message: 'Battery?', productId: 10 });

    expect(api.post).toHaveBeenCalledWith(
      ENDPOINTS.CHATBOT.CHAT,
      { product_id: 10, message: 'Battery?' },
      { timeout: CHAT_REQUEST_TIMEOUT_MS }
    );
  });

  it('omits product_id when continuing an existing conversation', async () => {
    api.post.mockResolvedValueOnce({
      data: { conversation_id: 2, answer: '25W charging', sources: [], has_context: true },
    });

    await sendChatMessage({
      message: 'Fast charging?',
      conversationId: 2,
      productId: 10,
    });

    expect(api.post).toHaveBeenCalledWith(
      ENDPOINTS.CHATBOT.CHAT,
      { conversation_id: 2, message: 'Fast charging?' },
      { timeout: CHAT_REQUEST_TIMEOUT_MS }
    );
  });

  it('lists, retrieves, and deletes conversations via chatbot endpoints', async () => {
    api.get.mockResolvedValueOnce({ data: [{ id: 1, title: 'Chat 1' }] });
    const list = await getConversations();
    expect(api.get).toHaveBeenCalledWith(ENDPOINTS.CHATBOT.CONVERSATIONS, {
      params: {},
    });
    expect(list).toHaveLength(1);

    api.get.mockResolvedValueOnce({ data: { id: 1, messages: [] } });
    const detail = await getConversationById(1);
    expect(api.get).toHaveBeenCalledWith(ENDPOINTS.CHATBOT.CONVERSATION_DETAIL(1));
    expect(detail.id).toBe(1);

    api.delete.mockResolvedValueOnce({});
    await deleteConversation(1);
    expect(api.delete).toHaveBeenCalledWith(ENDPOINTS.CHATBOT.CONVERSATION_DETAIL(1));
  });
});
