import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import ChatMessageList, {
  getMessageProductIds,
} from '../components/assistant/ChatMessageList';
import ConversationSidebar from '../components/assistant/ConversationSidebar';
import {
  ChevronIcon,
  PackageIcon,
  SendIcon,
  SparklesIcon,
  WarningIcon,
} from '../components/common/Icons';
import PageHeader from '../components/common/PageHeader';
import {
  deleteConversation,
  getConversationById,
  getConversations,
  sendChatMessage,
} from '../services/chatbotService';
import { getProductById } from '../services/productService';
import { formatPrice } from '../utils/formatters';

const MAX_MESSAGE_LENGTH = 2000;

function formatChatError(err) {
  const status = err?.status;
  const code = err?.originalError?.code;
  const rawMessage = err?.message || '';

  if (status === 429) {
    return {
      message:
        rawMessage ||
        'The AI assistant is currently busy (rate limit exceeded). Please try again shortly.',
      canRetry: true,
    };
  }
  if (status === 503) {
    return {
      message:
        rawMessage ||
        'The AI assistant service is temporarily unavailable. Please try again shortly.',
      canRetry: true,
    };
  }
  if (status === 404) {
    return {
      message: 'This conversation could not be found or has been deleted.',
      canRetry: false,
    };
  }
  if (status === 400) {
    return {
      message: rawMessage || 'Unable to process your question for this conversation.',
      canRetry: false,
    };
  }
  if (status === 504) {
    return {
      message:
        rawMessage && !/^request failed with status code 504/i.test(rawMessage)
          ? rawMessage
          : 'Request timed out while waiting for the assistant response. Please try again.',
      canRetry: true,
    };
  }
  if (code === 'ECONNABORTED' || /timeout/i.test(rawMessage)) {
    return {
      message:
        'Request timed out while waiting for the assistant response. Please try again.',
      canRetry: true,
    };
  }
  return {
    message: rawMessage || 'Unable to send message right now. Please try again.',
    canRetry: true,
  };
}

function AssistantPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const productParam = (searchParams.get('product') || '').trim();

  const [conversations, setConversations] = useState([]);
  const [isLoadingConversations, setIsLoadingConversations] = useState(true);
  const [conversationsError, setConversationsError] = useState('');
  const [deletingId, setDeletingId] = useState(null);

  const [activeConversationId, setActiveConversationId] = useState(null);
  const [activeConversationProduct, setActiveConversationProduct] = useState(null);
  const [messages, setMessages] = useState([]);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState('');

  const [urlProduct, setUrlProduct] = useState(null);
  const [isLoadingProduct, setIsLoadingProduct] = useState(false);
  const [productContextError, setProductContextError] = useState('');
  const [productsById, setProductsById] = useState({});

  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [failedRequest, setFailedRequest] = useState(null);

  const isSendingRef = useRef(false);
  const isMountedRef = useRef(true);
  const requestedProductIdsRef = useRef(new Set());
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadConversations = useCallback(async () => {
    setIsLoadingConversations(true);
    setConversationsError('');
    try {
      const list = await getConversations();
      setConversations(list);
    } catch (err) {
      setConversationsError(err?.message || 'Unable to load conversation history.');
    } finally {
      setIsLoadingConversations(false);
    }
  }, []);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  // Synchronize ?product=<id> context cleanly without attaching it to an existing general chat.
  useEffect(() => {
    if (!productParam) {
      setUrlProduct(null);
      setProductContextError('');
      setIsLoadingProduct(false);
      return;
    }

    setActiveConversationId(null);
    setActiveConversationProduct(null);
    setMessages([]);
    setDetailError('');
    setSendError('');
    setFailedRequest(null);

    if (!/^\d+$/.test(productParam)) {
      setUrlProduct(null);
      setProductContextError('Invalid product identifier in URL.');
      setIsLoadingProduct(false);
      return;
    }

    let isMounted = true;
    setIsLoadingProduct(true);
    setProductContextError('');

    getProductById(productParam)
      .then((productData) => {
        if (!isMounted) return;
        setUrlProduct(productData);
        if (productData && productData.id) {
          const pid = Number(productData.id);
          requestedProductIdsRef.current.add(pid);
          setProductsById((prev) => ({ ...prev, [pid]: productData }));
        }
      })
      .catch((err) => {
        if (!isMounted) return;
        setUrlProduct(null);
        setProductContextError(
          err?.status === 404
            ? 'Selected product was not found or is currently unavailable.'
            : err?.message || 'Unable to load selected product context.'
        );
      })
      .finally(() => {
        if (isMounted) setIsLoadingProduct(false);
      });

    return () => {
      isMounted = false;
    };
  }, [productParam]);

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    messagesEndRef.current?.scrollIntoView?.({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  }, [messages, isSending]);

  function handleNewChat() {
    setActiveConversationId(null);
    setActiveConversationProduct(null);
    setMessages([]);
    setDetailError('');
    setSendError('');
    setFailedRequest(null);
    setUrlProduct(null);
    setProductContextError('');
    if (productParam) {
      setSearchParams({}, { replace: true });
    }
  }

  function handleClearProductContext() {
    setUrlProduct(null);
    setProductContextError('');
    if (productParam) {
      setSearchParams({}, { replace: true });
    }
  }

  const handleSelectConversation = useCallback(
    async (conv) => {
      if (!conv?.id) return;
      if (productParam) {
        setSearchParams({}, { replace: true });
      }
      setUrlProduct(null);
      setProductContextError('');
      setSendError('');
      setFailedRequest(null);
      setDetailError('');
      setActiveConversationId(conv.id);
      setActiveConversationProduct(
        conv.product ? { id: conv.product, name: conv.product_name || 'Product' } : null
      );
      setIsLoadingDetail(true);

      try {
        const detail = await getConversationById(conv.id);
        setMessages(Array.isArray(detail.messages) ? detail.messages : []);
        setActiveConversationProduct(
          detail.product
            ? { id: detail.product, name: detail.product_name || 'Product' }
            : null
        );
      } catch (err) {
        setMessages([]);
        setDetailError(
          err?.status === 404
            ? 'Conversation not found or no longer available.'
            : err?.message || 'Unable to load conversation messages.'
        );
      } finally {
        setIsLoadingDetail(false);
      }
    },
    [productParam, setSearchParams]
  );

  async function handleDeleteConversation(conversationId) {
    if (deletingId === conversationId) return;
    setDeletingId(conversationId);
    setConversationsError('');
    try {
      await deleteConversation(conversationId);
      setConversations((prev) => prev.filter((item) => item.id !== conversationId));
      if (Number(activeConversationId) === Number(conversationId)) {
        setActiveConversationId(null);
        setActiveConversationProduct(null);
        setMessages([]);
        setSendError('');
        setFailedRequest(null);
        setDetailError('');
      }
    } catch (err) {
      setConversationsError(err?.message || 'Unable to delete conversation.');
    } finally {
      setDeletingId(null);
    }
  }

  async function dispatchMessage({ message, conversationId, productId }) {
    if (isSendingRef.current) return;
    const trimmed = String(message || '').trim();
    if (!trimmed) {
      setSendError('Please enter a question before sending.');
      return;
    }

    isSendingRef.current = true;
    setIsSending(true);
    setSendError('');
    setFailedRequest(null);

    const tempId = `temp-user-${Date.now()}`;
    const optimisticUserMsg = {
      id: tempId,
      role: 'USER',
      content: trimmed,
      sources: [],
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUserMsg]);
    setInputText('');

    try {
      const response = await sendChatMessage({
        message: trimmed,
        conversationId,
        productId,
      });

      const assistantMsg = {
        id: `assistant-${Date.now()}`,
        role: 'ASSISTANT',
        content: response.answer,
        sources: Array.isArray(response.sources) ? response.sources : [],
        has_context: response.has_context,
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);

      if (conversationId === null || conversationId === undefined) {
        setActiveConversationId(response.conversation_id);
        if (productId && urlProduct && Number(urlProduct.id) === Number(productId)) {
          setActiveConversationProduct({
            id: urlProduct.id,
            name: urlProduct.name,
          });
        }
      }

      loadConversations();
    } catch (err) {
      setMessages((prev) => prev.filter((item) => item.id !== tempId));
      setInputText(trimmed);

      const formatted = formatChatError(err);
      setSendError(formatted.message);
      if (err?.status === 404 && conversationId) {
        setActiveConversationId(null);
        setActiveConversationProduct(null);
      } else if (formatted.canRetry) {
        setFailedRequest({
          message: trimmed,
          conversationId,
          productId,
        });
      }
    } finally {
      isSendingRef.current = false;
      setIsSending(false);
    }
  }

  const hasUnresolvedProductContext =
    activeConversationId === null &&
    Boolean(productParam) &&
    (isLoadingProduct || Boolean(productContextError) || !urlProduct);

  function handleFormSubmit(event) {
    event.preventDefault();
    if (hasUnresolvedProductContext) {
      if (!productContextError && !isLoadingProduct) {
        setProductContextError('Selected product context is unavailable.');
      }
      return;
    }
    const targetConversationId = activeConversationId;
    const targetProductId =
      targetConversationId === null && urlProduct ? urlProduct.id : null;

    dispatchMessage({
      message: inputText,
      conversationId: targetConversationId,
      productId: targetProductId,
    });
  }

  function handleTextareaKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (!isSending && !hasUnresolvedProductContext && inputText.trim()) {
        handleFormSubmit(event);
      }
    }
  }

  function handleSelectSuggestion(question) {
    if (isSending || isLoadingDetail || hasUnresolvedProductContext) return;
    setInputText(question.slice(0, MAX_MESSAGE_LENGTH));
    inputRef.current?.focus?.();
  }

  const displayedProductBanner =
    activeConversationId !== null ? activeConversationProduct : urlProduct;
  const conversationProductId = displayedProductBanner?.id || null;

  useEffect(() => {
    const neededIds = new Set();
    const scopedPid = Number(conversationProductId);
    if (Number.isInteger(scopedPid) && scopedPid > 0) {
      neededIds.add(scopedPid);
    }

    for (const msg of messages) {
      for (const pid of getMessageProductIds(msg, conversationProductId)) {
        neededIds.add(pid);
      }
    }

    const missingIds = Array.from(neededIds).filter(
      (pid) => !requestedProductIdsRef.current.has(pid)
    );
    if (missingIds.length === 0) return;

    for (const pid of missingIds) {
      requestedProductIdsRef.current.add(pid);
    }

    Promise.allSettled(missingIds.map((pid) => getProductById(pid))).then((results) => {
      if (!isMountedRef.current) return;
      const loaded = {};
      results.forEach((result) => {
        if (result.status === 'fulfilled' && result.value?.id) {
          const product = result.value;
          loaded[Number(product.id)] = product;
        }
      });
      if (Object.keys(loaded).length > 0) {
        setProductsById((prev) => ({ ...prev, ...loaded }));
      }
    });
  }, [messages, conversationProductId]);

  const remainingCount = MAX_MESSAGE_LENGTH - inputText.length;
  const charCountClass =
    remainingCount === 0
      ? 'text-danger fw-semibold'
      : remainingCount <= 200
        ? 'text-warning-emphasis fw-medium'
        : 'text-muted';

  return (
    <div>
      <PageHeader
        eyebrow="Documentation-Grounded AI"
        title="Product Knowledge Assistant"
        subtitle="Ask natural-language questions backed by official product manuals, specifications, and warranty documents."
      />

      <div className="row g-4 align-items-stretch nxc-assistant-workspace">
        <div className="col-12 col-lg-4 col-xl-3">
          <ConversationSidebar
            conversations={conversations}
            activeConversationId={activeConversationId}
            isLoading={isLoadingConversations}
            errorMessage={conversationsError}
            deletingId={deletingId}
            onNewChat={handleNewChat}
            onSelectConversation={handleSelectConversation}
            onDeleteConversation={handleDeleteConversation}
            onRetry={loadConversations}
          />
        </div>

        <div className="col-12 col-lg-8 col-xl-9">
          <div className="nxc-card p-3 p-md-4 d-flex flex-column gap-3 h-100">
            {/* Product Context Banner */}
            {isLoadingProduct && (
              <div
                className="alert alert-info py-2 px-3 small mb-0 d-flex align-items-center gap-2"
                role="status"
              >
                <span className="spinner-border spinner-border-sm" aria-hidden="true" />
                <span>Loading selected product context...</span>
              </div>
            )}

            {productContextError && (
              <div
                className="alert alert-warning d-flex flex-wrap justify-content-between align-items-center gap-2 py-2 px-3 small mb-0"
                role="alert"
              >
                <span className="d-inline-flex align-items-center gap-2">
                  <WarningIcon size={16} />
                  <span>{productContextError}</span>
                </span>
                <button
                  type="button"
                  className="btn btn-outline-dark btn-sm"
                  onClick={handleClearProductContext}
                >
                  Switch to General Chat
                </button>
              </div>
            )}

            {displayedProductBanner && (
              <div
                className="border rounded-3 p-3 d-flex flex-wrap justify-content-between align-items-center gap-2"
                style={{
                  backgroundColor: 'var(--nxc-primary-soft)',
                  borderColor: 'rgba(79, 70, 229, 0.25)',
                }}
              >
                <div className="d-flex align-items-center gap-2">
                  <span
                    className="nxc-chat-avatar nxc-chat-avatar-ai"
                    aria-hidden="true"
                  >
                    <PackageIcon size={15} />
                  </span>
                  <div>
                    <div className="nxc-caption fw-semibold" style={{ color: 'var(--nxc-primary)' }}>
                      Product-Scoped Conversation
                    </div>
                    <div className="fw-bold text-dark">
                      {displayedProductBanner.name}
                      {urlProduct &&
                        Number(urlProduct.id) === Number(displayedProductBanner.id) &&
                        urlProduct.price && (
                          <span className="ms-2 fw-normal text-muted small nxc-tabular-nums">
                            ({formatPrice(urlProduct.price)})
                          </span>
                        )}
                    </div>
                  </div>
                </div>
                <div className="d-flex flex-wrap gap-2">
                  <Link
                    to={`/products/${displayedProductBanner.id}`}
                    className="nxc-btn nxc-btn-secondary btn-sm py-1 px-2"
                    style={{ minHeight: '2rem' }}
                  >
                    <span>View Product</span>
                    <ChevronIcon direction="right" size={13} />
                  </Link>
                  <button
                    type="button"
                    className="btn btn-outline-secondary btn-sm"
                    onClick={handleNewChat}
                    disabled={isSending}
                  >
                    New General Chat
                  </button>
                </div>
              </div>
            )}

            {detailError && (
              <div
                className="alert alert-danger py-2 px-3 small mb-0 d-flex align-items-center gap-2"
                role="alert"
              >
                <WarningIcon size={16} />
                <span>{detailError}</span>
              </div>
            )}

            <ChatMessageList
              messages={messages}
              isSending={isSending}
              isLoadingHistory={isLoadingDetail}
              activeProductName={displayedProductBanner?.name || ''}
              conversationProductId={conversationProductId}
              productsById={productsById}
              disableSuggestions={hasUnresolvedProductContext}
              onSelectSuggestion={handleSelectSuggestion}
              messagesEndRef={messagesEndRef}
            />

            {sendError && (
              <div
                className="alert alert-danger d-flex flex-wrap justify-content-between align-items-center gap-2 py-2 px-3 small mb-0"
                role="alert"
              >
                <span className="d-inline-flex align-items-center gap-2">
                  <WarningIcon size={16} className="flex-shrink-0" />
                  <span>{sendError}</span>
                </span>
                {failedRequest && (
                  <button
                    type="button"
                    className="btn btn-outline-danger btn-sm"
                    onClick={() => dispatchMessage(failedRequest)}
                    disabled={isSending}
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

            {/* Chat Composer */}
            <form onSubmit={handleFormSubmit} className="pt-1">
              <label htmlFor="assistant-message-input" className="visually-hidden">
                Ask a product question
              </label>

              <div className="nxc-composer-box">
                <textarea
                  ref={inputRef}
                  id="assistant-message-input"
                  rows="2"
                  className="form-control nxc-composer-textarea"
                  placeholder={
                    hasUnresolvedProductContext
                      ? 'Resolve or clear the unavailable product context above to send a message...'
                      : displayedProductBanner
                        ? `Ask a question about ${displayedProductBanner.name}...`
                        : 'Ask a question about any NexaCart product...'
                  }
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={handleTextareaKeyDown}
                  disabled={isSending || isLoadingDetail || hasUnresolvedProductContext}
                  maxLength={MAX_MESSAGE_LENGTH}
                />

                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 pt-2 mt-1 border-top">
                  <div className="d-flex flex-wrap align-items-center gap-3 nxc-caption">
                    <span className="d-none d-sm-inline-flex align-items-center gap-1">
                      <SparklesIcon size={12} className="text-primary" />
                      <span>Enter to send &middot; Shift+Enter for new line</span>
                    </span>
                    <span className={`nxc-tabular-nums ${charCountClass}`}>
                      {inputText.length} / {MAX_MESSAGE_LENGTH}
                    </span>
                  </div>

                  <button
                    type="submit"
                    className="nxc-btn nxc-btn-primary btn-sm py-2 px-3"
                    disabled={
                      isSending ||
                      isLoadingDetail ||
                      hasUnresolvedProductContext ||
                      !inputText.trim()
                    }
                  >
                    <SendIcon size={15} />
                    <span>{isSending ? 'Sending...' : 'Send'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

export default AssistantPage;
