import api from './api';
import { ENDPOINTS } from './endpoints';

export const CHAT_REQUEST_TIMEOUT_MS = 60000;

export async function sendChatMessage({
  message,
  conversationId = null,
  productId = null,
} = {}) {
  const payload = {
    message: String(message ?? '').trim(),
  };

  if (conversationId !== null && conversationId !== undefined && conversationId !== '') {
    payload.conversation_id = Number(conversationId);
  } else if (productId !== null && productId !== undefined && productId !== '') {
    payload.product_id = Number(productId);
  }

  const response = await api.post(ENDPOINTS.CHATBOT.CHAT, payload, {
    timeout: CHAT_REQUEST_TIMEOUT_MS,
  });
  return response.data;
}

export async function getConversations(params = {}) {
  const response = await api.get(ENDPOINTS.CHATBOT.CONVERSATIONS, { params });
  const data = response.data;
  if (Array.isArray(data)) {
    return data;
  }
  if (data && Array.isArray(data.results)) {
    return data.results;
  }
  return [];
}

export async function getConversationById(conversationId) {
  const response = await api.get(
    ENDPOINTS.CHATBOT.CONVERSATION_DETAIL(conversationId)
  );
  return response.data;
}

export async function deleteConversation(conversationId) {
  await api.delete(ENDPOINTS.CHATBOT.CONVERSATION_DETAIL(conversationId));
}
