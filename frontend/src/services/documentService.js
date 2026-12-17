import api from './api';
import { ENDPOINTS } from './endpoints';

const DOCUMENT_ACTION_TIMEOUT_MS = 60000;

export async function getDocuments() {
  const response = await api.get(ENDPOINTS.DOCUMENTS.LIST);
  const data = response.data;
  if (Array.isArray(data)) {
    return data;
  }
  if (data && Array.isArray(data.results)) {
    return data.results;
  }
  return [];
}

export async function getDocumentById(documentId) {
  const response = await api.get(ENDPOINTS.DOCUMENTS.DETAIL(documentId));
  return response.data;
}

export async function uploadDocument({ product, title, description = '', file }) {
  const formData = new FormData();
  formData.append('product', String(product));
  formData.append('title', String(title ?? '').trim());
  formData.append('description', String(description ?? '').trim());
  formData.append('file', file);

  const response = await api.post(ENDPOINTS.DOCUMENTS.LIST, formData, {
    timeout: DOCUMENT_ACTION_TIMEOUT_MS,
  });
  return response.data;
}

export async function indexDocument(documentId) {
  const response = await api.post(
    ENDPOINTS.DOCUMENTS.INDEX(documentId),
    {},
    { timeout: DOCUMENT_ACTION_TIMEOUT_MS }
  );
  return response.data;
}

export async function reindexDocument(documentId) {
  const response = await api.post(
    ENDPOINTS.DOCUMENTS.REINDEX(documentId),
    {},
    { timeout: DOCUMENT_ACTION_TIMEOUT_MS }
  );
  return response.data;
}

export async function getDocumentIndexStatus(documentId) {
  const response = await api.get(ENDPOINTS.DOCUMENTS.INDEX_STATUS(documentId));
  return response.data;
}

export async function deleteDocument(documentId) {
  await api.delete(ENDPOINTS.DOCUMENTS.DETAIL(documentId));
}
