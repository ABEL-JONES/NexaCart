import { useState } from 'react';
import {
  ChevronIcon,
  PackageIcon,
  SparklesIcon,
  TrashIcon,
} from '../common/Icons';
import { SkeletonBlock } from '../common/Skeletons';

function formatShortDate(isoValue) {
  if (!isoValue) return '';
  const dt = new Date(isoValue);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
}

function ConversationSidebar({
  conversations = [],
  activeConversationId = null,
  isLoading = false,
  errorMessage = '',
  deletingId = null,
  onNewChat,
  onSelectConversation,
  onDeleteConversation,
  onRetry,
}) {
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [isMobileExpanded, setIsMobileExpanded] = useState(false);

  function handleConfirmDelete(conversationId) {
    setConfirmDeleteId(null);
    onDeleteConversation(conversationId);
  }

  return (
    <aside
      aria-label="Conversation history"
      className="nxc-card p-3 d-flex flex-column gap-3 h-100"
    >
      <div className="d-flex justify-content-between align-items-center gap-2">
        <div className="d-flex align-items-center gap-2">
          <h2 className="h6 nxc-heading mb-0">Conversations</h2>
          {!isLoading && conversations.length > 0 && (
            <span className="nxc-badge nxc-badge-neutral nxc-tabular-nums">
              {conversations.length}
            </span>
          )}
        </div>

        <div className="d-flex align-items-center gap-2">
          <button
            type="button"
            className="btn btn-outline-secondary btn-sm d-inline-flex d-lg-none align-items-center gap-1"
            aria-expanded={isMobileExpanded}
            aria-controls="assistant-sidebar-panel"
            onClick={() => setIsMobileExpanded((prev) => !prev)}
          >
            <span>{isMobileExpanded ? 'Hide' : 'History'}</span>
            <ChevronIcon direction={isMobileExpanded ? 'up' : 'down'} size={14} />
          </button>

          <button
            type="button"
            className="nxc-btn nxc-btn-primary btn-sm py-1 px-3"
            style={{ minHeight: '2rem' }}
            onClick={() => {
              setConfirmDeleteId(null);
              setIsMobileExpanded(false);
              onNewChat();
            }}
          >
            + New Chat
          </button>
        </div>
      </div>

      <div
        id="assistant-sidebar-panel"
        className={`collapse d-lg-block ${isMobileExpanded ? 'show' : ''}`}
      >
        {isLoading ? (
          <div className="d-flex flex-column gap-2 py-2" role="status" aria-live="polite">
            <span className="visually-hidden">Loading conversations...</span>
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="p-2 border rounded-3">
                <SkeletonBlock width="80%" height="0.95rem" className="mb-2" />
                <SkeletonBlock width="45%" height="0.75rem" />
              </div>
            ))}
          </div>
        ) : errorMessage ? (
          <div className="alert alert-danger small mb-0" role="alert">
            <div className="mb-2">{errorMessage}</div>
            <button
              type="button"
              className="btn btn-outline-danger btn-sm"
              onClick={onRetry}
            >
              Retry
            </button>
          </div>
        ) : conversations.length === 0 ? (
          <div className="border rounded-3 p-4 text-center text-muted small bg-light">
            <div className="mb-2 text-primary">
              <SparklesIcon size={22} />
            </div>
            No conversations yet. Ask a product question to get started.
          </div>
        ) : (
          <div className="nxc-assistant-sidebar-list d-flex flex-column gap-2 pe-1">
            {conversations.map((conv) => {
              const isActive = Number(activeConversationId) === Number(conv.id);
              const isConfirming = confirmDeleteId === conv.id;
              const isDeleting = deletingId === conv.id;

              return (
                <div
                  key={conv.id}
                  className={`nxc-conv-item p-2 p-md-3 ${isActive ? 'is-active' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeleteId(null);
                      setIsMobileExpanded(false);
                      onSelectConversation(conv);
                    }}
                    aria-current={isActive ? 'true' : undefined}
                    className="btn btn-link text-start text-decoration-none p-0 w-100 text-dark"
                  >
                    <div
                      className="fw-semibold small text-truncate"
                      title={conv.title}
                    >
                      {conv.title}
                    </div>
                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-1 mt-2">
                      {conv.product_name ? (
                        <span className="nxc-badge nxc-badge-primary">
                          <PackageIcon size={11} />
                          <span>{conv.product_name}</span>
                        </span>
                      ) : (
                        <span className="nxc-badge nxc-badge-neutral">
                          General
                        </span>
                      )}
                      <span className="nxc-caption nxc-tabular-nums">
                        {formatShortDate(conv.updated_at)}
                      </span>
                    </div>
                  </button>

                  <div className="mt-2 pt-2 border-top d-flex justify-content-end gap-2">
                    {!isConfirming ? (
                      <button
                        type="button"
                        className="btn btn-link btn-sm text-danger text-decoration-none p-0 d-inline-flex align-items-center gap-1"
                        aria-label={`Delete conversation ${conv.title}`}
                        onClick={() => setConfirmDeleteId(conv.id)}
                        disabled={isDeleting}
                      >
                        <TrashIcon size={13} />
                        <span>{isDeleting ? 'Deleting...' : 'Delete'}</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm py-0 px-2"
                          onClick={() => handleConfirmDelete(conv.id)}
                          disabled={isDeleting}
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline-secondary btn-sm py-0 px-2"
                          onClick={() => setConfirmDeleteId(null)}
                          disabled={isDeleting}
                        >
                          Cancel
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}

export default ConversationSidebar;
