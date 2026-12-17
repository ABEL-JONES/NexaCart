import {
  SparklesIcon,
  UserIcon,
  WarningIcon,
} from '../common/Icons';
import { SkeletonBlock, SkeletonText } from '../common/Skeletons';
import AssistantProductCard from './AssistantProductCard';

export function getMessageProductIds(message, conversationProductId = null) {
  if (!message || message.role !== 'ASSISTANT') return [];

  const seen = new Set();
  const orderedIds = [];

  const addProductId = (rawId) => {
    const numericId = Number(rawId);
    if (Number.isInteger(numericId) && numericId > 0 && !seen.has(numericId)) {
      seen.add(numericId);
      orderedIds.push(numericId);
    }
  };

  const scopedId = Number(conversationProductId);
  const isProductScoped = Number.isInteger(scopedId) && scopedId > 0;
  if (isProductScoped) {
    addProductId(scopedId);
  }

  if (message.has_context === false) {
    return orderedIds;
  }

  if (Array.isArray(message.sources)) {
    for (const src of message.sources) {
      addProductId(src?.product_id);
    }
  }

  return orderedIds;
}

function formatMessageTime(isoValue) {
  if (!isoValue) return '';
  const dt = new Date(isoValue);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getSuggestedQuestions(activeProductName) {
  if (activeProductName) {
    return [
      `What are the key specifications of ${activeProductName}?`,
      `What warranty coverage is included with ${activeProductName}?`,
      `What devices are compatible with ${activeProductName}?`,
      `Are there setup or usage instructions for ${activeProductName}?`,
    ];
  }
  return [
    'What is the warranty coverage on HP laptops?',
    'Which smartphone supports 25W fast charging?',
    'What are the battery and display specifications?',
  ];
}

function ChatMessageList({
  messages = [],
  isSending = false,
  isLoadingHistory = false,
  activeProductName = '',
  conversationProductId = null,
  productsById = {},
  disableSuggestions = false,
  onSelectSuggestion,
  messagesEndRef,
}) {
  if (isLoadingHistory) {
    return (
      <div
        className="flex-grow-1 d-flex flex-column gap-3 py-3"
        role="status"
        aria-live="polite"
      >
        <span className="visually-hidden">Loading conversation messages...</span>
        <SkeletonBlock width="55%" height="4.25rem" rounded className="ms-auto" />
        <SkeletonText lines={3} className="w-75" />
        <SkeletonBlock width="65%" height="4.5rem" rounded />
      </div>
    );
  }

  const suggestions = getSuggestedQuestions(activeProductName);

  return (
    <div
      className="flex-grow-1 nxc-chat-scroll d-flex flex-column gap-3 pe-1"
      aria-label="Chat messages"
    >
      {messages.length === 0 && !isSending ? (
        <div className="my-auto text-center p-4 p-md-5 border rounded-4 bg-light">
          <div className="d-inline-flex align-items-center justify-content-center mb-3">
            <span
              className="nxc-chat-avatar nxc-chat-avatar-ai"
              style={{ width: '3rem', height: '3rem' }}
              aria-hidden="true"
            >
              <SparklesIcon size={22} />
            </span>
          </div>

          <div className="mb-2">
            <span className="nxc-eyebrow-badge">NexaCart AI Assistant</span>
          </div>

          <h3 className="h5 nxc-heading mb-2">
            {activeProductName
              ? `Ask about ${activeProductName}`
              : 'Ask NexaCart Product Assistant'}
          </h3>

          <p
            className="small text-muted mb-4"
            style={{ maxWidth: '52ch', marginInline: 'auto' }}
          >
            {activeProductName
              ? `Ask questions about ${activeProductName} specifications, warranty, compatibility, or usage instructions. Answers cite official product documents.`
              : 'Ask natural-language questions about catalog products. Responses are strictly grounded in uploaded product manuals, specs, and warranty sheets.'}
          </p>

          {!disableSuggestions && (
            <div>
              <div className="nxc-caption fw-semibold mb-2">
                Try asking:
              </div>
              <div className="d-flex flex-wrap justify-content-center gap-2">
                {suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    className="nxc-suggestion-chip"
                    onClick={() => onSelectSuggestion?.(suggestion)}
                  >
                    <SparklesIcon size={13} className="text-primary" />
                    <span>{suggestion}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        messages.map((msg) => {
          const isUser = msg.role === 'USER';
          const hasExplicitNoContext = !isUser && msg.has_context === false;
          const relatedProductIds = isUser
            ? []
            : getMessageProductIds(msg, conversationProductId);
          const relatedProducts = relatedProductIds
            .map((pid) => productsById[pid])
            .filter((prod) => prod && prod.id && prod.is_active !== false);

          return (
            <div
              key={msg.id}
              className={`d-flex align-items-end gap-2 ${
                isUser ? 'justify-content-end' : 'justify-content-start'
              }`}
            >
              {!isUser && (
                <span
                  className="nxc-chat-avatar nxc-chat-avatar-ai d-none d-sm-inline-flex"
                  aria-hidden="true"
                >
                  <SparklesIcon size={15} />
                </span>
              )}

              <div
                className={`p-3 ${isUser ? 'nxc-bubble-user' : 'nxc-bubble-ai'}`}
              >
                <div className="d-flex justify-content-between align-items-center gap-3 mb-1">
                  <span className="small fw-semibold">
                    {isUser ? 'You' : 'NexaCart AI'}
                  </span>
                  {msg.created_at && (
                    <span
                      className={`nxc-tabular-nums ${
                        isUser ? 'text-white-50' : 'text-muted'
                      }`}
                      style={{ fontSize: '0.72rem' }}
                    >
                      {formatMessageTime(msg.created_at)}
                    </span>
                  )}
                </div>

                <div
                  style={{
                    whiteSpace: 'pre-wrap',
                    overflowWrap: 'anywhere',
                    lineHeight: 1.65,
                  }}
                >
                  {msg.content}
                </div>

                {hasExplicitNoContext && (
                  <div className="mt-2 pt-2 border-top small text-muted d-flex align-items-center gap-2">
                    <WarningIcon size={14} className="text-warning flex-shrink-0" />
                    <span>
                      No matching information was found in currently indexed documentation.
                    </span>
                  </div>
                )}

                {relatedProducts.length > 0 && (
                  <div className="mt-3 pt-2 border-top">
                    <div className="nxc-label mb-2">
                      {relatedProducts.length === 1
                        ? 'Related Product'
                        : 'Related Products'}
                    </div>
                    <div className="nxc-assistant-products-grid">
                      {relatedProducts.map((product) => (
                        <AssistantProductCard key={product.id} product={product} />
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {isUser && (
                <span
                  className="nxc-chat-avatar nxc-chat-avatar-user d-none d-sm-inline-flex"
                  aria-hidden="true"
                >
                  <UserIcon size={15} />
                </span>
              )}
            </div>
          );
        })
      )}

      {isSending && (
        <div className="d-flex align-items-end gap-2">
          <span
            className="nxc-chat-avatar nxc-chat-avatar-ai d-none d-sm-inline-flex"
            aria-hidden="true"
          >
            <SparklesIcon size={15} />
          </span>
          <div
            className="nxc-bubble-ai p-3 text-muted small d-inline-flex align-items-center gap-2"
            role="status"
          >
            <div
              className="spinner-border spinner-border-sm text-primary"
              aria-hidden="true"
            />
            <span>Searching product documentation...</span>
          </div>
        </div>
      )}

      <div ref={messagesEndRef} />
    </div>
  );
}

export default ChatMessageList;
