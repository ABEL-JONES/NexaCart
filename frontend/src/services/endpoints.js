// Central backend API endpoint map matching Django URL routes under /api/

export const CATEGORIES_UPDATED_EVENT = 'nexacart:categories-updated';

export const ENDPOINTS = {
  AUTH: {
    REGISTER: '/accounts/register/',
    LOGIN: '/accounts/login/',
    TOKEN_REFRESH: '/accounts/token/refresh/',
    TOKEN_VERIFY: '/accounts/token/verify/',
    PROFILE: '/accounts/profile/',
    USERS: '/accounts/users/',
  },
  CATALOG: {
    CATEGORIES: '/categories/',
    CATEGORY_DETAIL: (id) => `/categories/${id}/`,
    PRODUCTS: '/products/',
    PRODUCT_DETAIL: (id) => `/products/${id}/`,
  },
  DOCUMENTS: {
    LIST: '/documents/',
    DETAIL: (id) => `/documents/${id}/`,
    INDEX: (id) => `/documents/${id}/index/`,
    REINDEX: (id) => `/documents/${id}/reindex/`,
    INDEX_STATUS: (id) => `/documents/${id}/index-status/`,
    PRODUCT_DOCUMENTS: (productId) => `/products/${productId}/documents/`,
    KNOWLEDGE_SEARCH: '/knowledge/search/',
  },
  CHATBOT: {
    CHAT: '/chatbot/chat/',
    CONVERSATIONS: '/chatbot/conversations/',
    CONVERSATION_DETAIL: (id) => `/chatbot/conversations/${id}/`,
  },
  CART: {
    DETAIL: '/cart/',
    ITEMS: '/cart/items/',
    ITEM_DETAIL: (itemId) => `/cart/items/${itemId}/`,
    CLEAR: '/cart/clear/',
  },
  ADDRESSES: {
    LIST: '/addresses/',
    DETAIL: (id) => `/addresses/${id}/`,
  },
  ORDERS: {
    LIST_CREATE: '/orders/',
    DETAIL: (id) => `/orders/${id}/`,
    CANCEL: (id) => `/orders/${id}/cancel/`,
    ADMIN_LIST: '/orders/admin/',
    ADMIN_DASHBOARD: '/orders/admin/dashboard/',
    ADMIN_SUMMARY: '/orders/admin/summary/',
    ADMIN_DETAIL: (id) => `/orders/admin/${id}/`,
    ADMIN_STATUS: (id) => `/orders/admin/${id}/status/`,
  },
};
