# NexaCart – Chronological Development Log

> **Note on completeness:** Earlier phases (Phases 1 through 7.3.1) were completed prior to establishing this permanent log and are summarized below from handover records and verified against the current repository structure (`accounts`, `products`, `documents`, `chatbot`, `services`, `config`). Completion timestamps are intentionally omitted where exact historical dates are not recorded in the repository.

---

## Summary of Earlier Completed Phases

- **Phase 1 – Django Backend Initialization:** Created `config` project, Django apps (`accounts`, `products`, `documents`, `chatbot`), `services/`, `backend/venv/` (`Python 3.14.2`), `.env`, `.gitignore`, and `requirements.txt` (`Django==6.0.11`).
- **Phase 2 – MySQL Database Configuration:** Configured `django.db.backends.mysql` (`nexacart_db`), `python-dotenv`, DRF, `corsheaders` (`http://localhost:5173`), SimpleJWT defaults, and media storage roots.
- **Phase 3 – JWT Authentication (`accounts`):** Implemented registration, login, token refresh/verify, profile retrieval/update, and admin user list using Django's built-in `User` model (`10` tests passing).
- **Phase 4 – Product & Category Management (`products`):** Implemented `Category` and `Product` models, slugs, search/filter/sort APIs, image validation, and admin registration (`11` tests passing).
- **Phase 5 – Document Management & Extraction (`documents`, `services/document_service.py`):** Implemented private PDF/TXT uploads (`private_media/`), 10 MB + content signature validation, `pypdf` page-preserving extraction (`--- Page N ---`), and extraction status tracking (`10` tests passing).
- **Phase 6 – Chunking, Local Embeddings & ChromaDB (`services/{chunking,embedding,chroma,indexing}_service.py`):** Implemented 500-word/80-word overlap chunking, local `sentence-transformers/all-MiniLM-L6-v2` singleton embeddings (384 dimensions), persistent ChromaDB (`vector_store/`, cosine distance), failure-safe chunk replacement (`replace_document_chunks`), admin indexing/search endpoints, and real-model validation (`16` indexing/embedding/chunking/Chroma/API tests passing; `26` total in `documents`).
- **Phase 7.1 – Gemini API Integration (`services/gemini_service.py`, `chatbot/management/commands/test_gemini.py`):** Configured `google-genai==3.9.0` Interactions API, sanitized error mapping, live `test_gemini` connectivity verification, and bounded exponential backoff for HTTP 503 (`max 2 retries`, honoring `Retry-After`) (`17` tests passing in `chatbot/tests.py`).
- **Phase 7.2.1 – RAG Answer Generation (`services/rag_service.py`):** Implemented `generate_product_answer()`, active product/category filtering, `MIN_SIMILARITY_SCORE = 0.18` relevance floor, `NO_CONTEXT_ANSWER` fallback, prompt-injection guards, and deduplicated source metadata.
- **Phase 7.3.1 – Conversation Management & Chatbot REST API (`chatbot/{models,serializers,views,urls}.py`):** Implemented `Conversation` and `Message` models (`chatbot/migrations/0001_initial.py`), concise local title generation (`build_conversation_title`), `POST /api/chatbot/chat/`, and `GET/DELETE /api/chatbot/conversations/` with strict ownership enforcement and atomic message persistence.

---

## Phase 7.3.2 – Conversation-Aware RAG

### Scope & Verified Implementation
Extended `backend/services/rag_service.py` and `backend/chatbot/views.py` so follow-up customer questions leverage prior turns within the same active conversation without compromising document grounding or product isolation:

- **Conversation History Retrieval (`get_recent_conversation_history()`):**
  - Validates that the `Conversation` instance is saved, `is_active=True`, and owned by `user` (`conversation.user_id == user.id`) before reading history.
  - Fetches the latest `DEFAULT_HISTORY_LIMIT = 10` messages ordered by `('-created_at', '-id')` and reverses them into chronological order, including both `USER` and `ASSISTANT` turns while skipping blank messages.
  - Cross-conversation product isolation guard prevents passing a mismatched `product_id` alongside a product-scoped `Conversation`.
- **History Normalization (`_normalize_history_entries()`):**
  - Supports explicit `conversation_history` lists by validating `dict` structure and `USER`/`ASSISTANT` roles, stripping whitespace, and trimming to the most recent `limit` entries.
- **Conversation-Aware Prompts (`build_rag_prompt()`):**
  - Formats prompt sections cleanly into `<conversation_history>`, `<retrieved_context>`, and `<current_question>` when history is present (preserving `<retrieved_context>` + `<customer_question>` when omitted).
  - Grounding rules in `RAG_SYSTEM_INSTRUCTION` restrict `<conversation_history>` to resolving references/pronouns only while keeping `<retrieved_context>` as the sole source of product facts and marking both `<conversation_history>` and `<retrieved_context>` as untrusted reference data.
- **Chat API Integration (`ChatView.post()` in `backend/chatbot/views.py`):**
  - Passes `conversation=conversation` and `conversation_user=request.user` into `generate_product_answer()` prior to saving the new user/assistant turn, ensuring the current message is never duplicated inside its own history and no orphan messages are written if RAG fails.

---

## Phase 7.3.3 – Contextual Retrieval Enhancement

### Scope & Verified Implementation
Added deterministic, rule-based contextual retrieval resolution in `backend/services/rag_service.py` so ChromaDB semantic search accurately retrieves chunks for follow-up questions in both product-scoped and general conversations without extra LLM calls:

- **Modified Production Files:**
  - `backend/services/rag_service.py`: Added `ContextualQueryResult`, `_find_mentioned_products()`, `_needs_contextual_resolution()`, `_extract_previous_user_topic()`, `resolve_contextual_query()`, and wired `contextual_query.retrieval_query` into `generate_product_answer()` before calling `search_knowledge_base()`.
- **Core Capabilities Implemented:**
  - **Longest-first product matching:** `_find_mentioned_products()` uses case-insensitive word boundaries sorted by descending product-name length with span tracking to avoid substring double-matching (e.g., `"Samsung Galaxy S24"` vs `"Samsung Galaxy S24 Ultra"`).
  - **Follow-up detection:** `_needs_contextual_resolution()` identifies pronouns/generic product terms (`_PRONOUN_OR_REF_PATTERN`), elliptical follow-up prefixes (`_ELLIPTICAL_PREFIX_PATTERN`), and short queries (`<= 4` words).
  - **Product-scoped vs. general conversations:** Single-product conversations use `explicit_product_name`; general conversations resolve only against active products in active categories with `INDEXED` documents (`active_product_names`), preventing inactive products from earlier turns from polluting retrieval queries.
  - **Multiple-product ambiguity handling:** When the most recent product-mentioning turn names multiple products, plural/comparative follow-ups (`_PLURAL_OR_COMPARE_PATTERN`, e.g., `"Which one charges faster?"`) include candidate products (`"Product A and Product B: <question>"`, `is_ambiguous=True`), whereas singular pronoun follow-ups leave `retrieval_query` unpinned so no product is chosen arbitrarily.
  - **Elliptical product switch topic carry-over:** `_extract_previous_user_topic()` carries the prior user topic onto short product-switch queries (`"What about Google Pixel 9?"`).
  - **Original question preservation & threshold:** `contextual_query.retrieval_query` affects only `search_knowledge_base()`; Gemini always receives the unmodified `cleaned_question` in `<current_question>`, and retrieved chunks remain subject to `MIN_SIMILARITY_SCORE = 0.18`.
  - **Gemini quota protection:** Query enhancement is 100% Python rule-based and triggers zero additional Gemini API requests.
- **Test Files & Coverage Expansion (`backend/chatbot/tests_rag.py`, `backend/chatbot/tests_api.py`):**
  - Added `test_resolve_contextual_query_unambiguous_elliptical_and_ambiguous_cases` and `test_unfiltered_conversation_followup_enhances_retrieval_without_altering_gemini_question` in `chatbot/tests_rag.py`, plus `test_chat_api_general_conversation_contextual_retrieval_and_unchanged_question` in `chatbot/tests_api.py`.
  - Followed by a compliance audit and final coverage pass adding **8 additional mocked test methods** in `backend/chatbot/tests_rag.py` (`RAGServiceTests`):
    1. `test_multiple_product_ambiguous_singular_followup_through_rag`
    2. `test_multiple_product_comparative_followup_through_rag`
    3. `test_explicit_product_switch_through_rag`
    4. `test_short_elliptical_followup_without_pronoun`
    5. `test_case_insensitive_product_name_matching`
    6. `test_followup_with_history_containing_no_product_falls_back_safely`
    7. `test_inactive_product_in_earlier_history_not_injected_into_query`
    8. `test_similarity_threshold_rejects_weak_chunks_on_contextual_query`

### Verification Results (Latest Run)
Executed in `backend/venv` against MySQL (`test_nexacart_db`):
- `python manage.py check` — **Passed** (`System check identified no issues (0 silenced).`).
- `python manage.py test chatbot -v 2` — **54 passed** in `19.828s` (`OK`) (`ChatbotAPITests`: 11, `RAGServiceTests`: 26, `GeminiServiceTests`: 17).
- `python manage.py test -v 2` — **101 passed** in `63.731s` (`OK`) (`accounts`: 10, `products`: 11, `documents`: 26, `chatbot`: 54).

### Known Testing Limitations
- Contextual retrieval unit and API tests mock `services.rag_service.search_knowledge_base` and `services.rag_service.generate_text` to avoid live Gemini quota consumption and heavy model/vector runs; therefore, live semantic ranking sensitivity to rewritten queries is not evaluated in these mocked suites.

---

## Phase 7.4.1 – Frontend Setup and Architecture

### Changes Made
Established the React + Vite + Bootstrap 5 frontend architecture inside `frontend/` without modifying any backend functionality:
- Initialized Vite React (`package.json`, `vite.config.js` configured for port `5173`, `index.html`) and preserved existing `frontend/` directories (`public/`, `src/assets/`, `src/context/`, `src/hooks/`, `src/utils/`).
- Configured Bootstrap 5 (`bootstrap/dist/css/bootstrap.min.css` and `bootstrap/dist/js/bootstrap.bundle.min.js` imported in `src/main.jsx`) and global styles (`src/styles/global.css`).
- Configured Axios client (`src/services/api.js`) reading `VITE_API_BASE_URL`, attaching Bearer tokens via a request interceptor, and normalizing errors via a response interceptor (auto-refresh deferred to Phase 7.4.2), paired with centralized Django endpoint definitions (`src/services/endpoints.js`).
- Configured React Router DOM (`BrowserRouter` in `src/main.jsx`, `src/routes/AppRoutes.jsx`, `src/routes/ProtectedRoute.jsx`) with `MainLayout` (`Navbar`, `Footer`), public/auth/protected-customer/protected-admin route shells, 404 fallback, and a temporary `HomePage` verification screen.
- Added frontend environment template (`frontend/.env.example`), local dev `.env`, and `frontend/.gitignore`.

### Files Created
- `frontend/package.json`, `frontend/package-lock.json`, `frontend/vite.config.js`, `frontend/index.html`, `frontend/.gitignore`, `frontend/.env.example`, `frontend/.env` (git-ignored)
- `frontend/src/main.jsx`, `frontend/src/App.jsx`, `frontend/src/styles/global.css`
- `frontend/src/layouts/MainLayout.jsx`, `frontend/src/components/layout/Navbar.jsx`, `frontend/src/components/layout/Footer.jsx`, `frontend/src/components/common/PageHeader.jsx`
- `frontend/src/routes/AppRoutes.jsx`, `frontend/src/routes/ProtectedRoute.jsx`
- `frontend/src/services/api.js`, `frontend/src/services/endpoints.js`
- `frontend/src/pages/HomePage.jsx`, `frontend/src/pages/RoutePlaceholderPage.jsx`, `frontend/src/pages/NotFoundPage.jsx`

### Dependencies Added (`frontend/package.json`)
- Dependencies: `react` (`^19.3.1`), `react-dom` (`^19.3.1`), `react-router-dom` (`^7.18.7`), `axios` (`^1.22.0`), `bootstrap` (`^5.3.9`).
- DevDependencies: `vite` (`^8.4.2`), `@vitejs/plugin-react` (`^6.3.1`).

### Verification Results
- **Production build (`npm run build`):** Passed — transformed `95` modules in `382ms` (`dist/index.html` `0.42 kB`, `dist/assets/index-*.css` `230.86 kB` including Bootstrap 5, `dist/assets/index-*.js` `405.52 kB`).
- **Vite dev server (`npm run dev -- --port 5173`):** Started in `356 ms` at `http://localhost:5173/`; HTTP requests to `/` and `/src/main.jsx` returned `HTTP 200`.
- **Module, Axios, env, and routing verification (Vite SSR `createServer` + `renderToString` with `StaticRouter`):** Verified `API_BASE_URL` = `http://127.0.0.1:8000/api`, `api.defaults.baseURL` = `http://127.0.0.1:8000/api`, `1` request interceptor, `1` response interceptor, `ENDPOINTS.CHATBOT.CHAT` = `/chatbot/chat/`, and error-free rendering across `/`, `/products`, `/login`, `/register`, `/assistant`, `/profile`, `/admin`, and `/nonexistent`.
- **Backend integrity (`python manage.py check` in `backend/venv`):** Passed (`0` issues); no backend files were modified.
- **Browser DevTools limitation:** Automated Chrome DevTools browser verification could not connect (`DevToolsActivePort` not found at `C:\Users\abelj\AppData\Local\Google\Chrome\User Data\DevToolsActivePort`), so live in-browser console inspection in Chrome was not executed directly and was supplemented by Vite HTTP + SSR module/render verification above.

---

## Phase 7.4.2 – Authentication Integration

### Changes Made
Implemented complete React JWT authentication integrated with the existing Django `accounts` API (`backend/accounts/` + SimpleJWT):
- **Token Management (`src/utils/tokenStorage.js`):** Added safe `localStorage` helpers (`getTokens`, `setTokens`, `getStoredUser`, `setStoredUser`, `clearAuthStorage`) storing access/refresh tokens and non-sensitive user metadata (never passwords).
- **Axios Refresh Pipeline (`src/services/api.js`, `src/services/authService.js`):** Implemented Bearer request header attachment, single-flight 401 token refresh (`POST /api/accounts/token/refresh/` updating `access` and rotated `refresh`), concurrent request queuing (`failedQueue`), infinite-loop guards (`_retry` + `SKIP_REFRESH_PATHS`), error normalization, and `registerAuthFailureHandler`.
- **Auth State & Hooks (`src/context/AuthContext.jsx`, `src/hooks/useAuth.js`):** Implemented `AuthProvider` and `useAuth()` managing `user`, `isAuthenticated`, `isAdmin` (`is_staff || is_superuser`), `isInitializing`, `isSubmitting`, `authError`, persistent session restoration (`GET /api/accounts/profile/`), `login`, `register`, and client-side `logout` (no backend logout endpoint exists).
- **Pages, Routes & Navbar (`src/pages/RegisterPage.jsx`, `src/pages/LoginPage.jsx`, `src/routes/ProtectedRoute.jsx`, `src/routes/AppRoutes.jsx`, `src/components/layout/Navbar.jsx`, `src/App.jsx`, `src/main.jsx`):** Built Bootstrap 5 registration (all 6 `RegisterSerializer` fields + password toggles + validation feedback) and login (`username` + `password` + `from` redirect-back), updated `ProtectedRoute` with session-restore loading & admin/customer enforcement, updated `App.jsx` to wrap `AppRoutes` in `AuthProvider`, and wired `Navbar` to update dynamically on login/logout and role changes.

### Files Created
- `frontend/src/utils/tokenStorage.js`
- `frontend/src/services/authService.js`
- `frontend/src/context/AuthContext.jsx`
- `frontend/src/hooks/useAuth.js`
- `frontend/src/pages/LoginPage.jsx`
- `frontend/src/pages/RegisterPage.jsx`
- `frontend/src/test/setup.js`, `frontend/src/test/api.test.js`, `frontend/src/test/auth.test.jsx`

### Files Modified
- `frontend/src/services/api.js`, `frontend/src/routes/ProtectedRoute.jsx`, `frontend/src/routes/AppRoutes.jsx`, `frontend/src/components/layout/Navbar.jsx`, `frontend/src/App.jsx`, `frontend/src/main.jsx`
- `frontend/vite.config.js`, `frontend/package.json`, `frontend/package-lock.json`

### Dev Dependencies Added (`frontend/package.json`)
- `vitest` (`^5.1.2`), `jsdom` (`^31.3.0`), `@testing-library/react` (`^16.3.3`), `@testing-library/dom` (`^10.4.2`), `@testing-library/jest-dom` (`^8.0.0`) (test runner dev dependencies only).

### Verification Results
- **Frontend tests (`npm test` / `vitest run`):** Passed — `2` test files passed, `13` tests passed in `3.96s`:
  - `src/test/api.test.js` (`5` passed): Bearer header attachment/omission, 401 refresh + rotated refresh persistence + single retry, refresh failure cleanup & auth failure callback, skip refresh on `/accounts/login/`, concurrent 401 request queuing with single refresh call.
  - `src/test/auth.test.jsx` (`8` passed): registration + redirect to login, client & backend registration validation errors, login + token storage + password visibility + logout + Navbar updates, invalid login 401 handling, persistent session restore via `fetchUserProfile`, unauthenticated redirect to `/login` and return to original destination, customer blocked from `/admin`, admin allowed on `/admin` with Admin badge/link.
- **Production build (`npm run build`):** Passed — `101` modules transformed in `490ms` (`dist/index.html` `0.42 kB`, `dist/assets/index-*.css` `230.86 kB`, `dist/assets/index-*.js` `420.56 kB`).
- **Backend checks (`backend/venv`):** `python manage.py check` passed (`0` issues); `python manage.py test accounts -v 2` passed (`10` tests in `8.011s`, `OK`); no backend files were modified.

---

## Phase 7.4.3 – Customer Storefront

### Changes Made
Implemented the responsive customer-facing e-commerce storefront in `frontend/`, integrated directly with Django's `products` and `categories` REST endpoints without modifying backend business logic:
- **Catalog API Services & Formatters:** Added `categoryService.js` (`getCategories()`), `productService.js` (`buildProductQueryParams()`, `getProducts()`, `getProductById()`), and `utils/formatters.js` (`formatPrice`, `getDiscountPercentage`, `resolveMediaUrl`).
- **Storefront UI Components:** Added `ProductImage.jsx` (consistent responsive framing and `null`/`onError` SVG fallback) and `ProductCard.jsx` (category/stock badges, brand, INR pricing, discount badge, detail link).
- **Homepage (`src/pages/HomePage.jsx`):** Replaced the temporary setup screen with hero section (`"Discover Products You'll Love"` + Shop Now & AI Assistant CTAs), live backend category grid linking to `/products?category=<id>`, `"Latest Arrivals"` selection from `GET /api/products/?ordering=-created_at`, and AI Assistant promotional section.
- **Product Catalog (`src/pages/ProductsPage.jsx`):** Added URL-synced (`useSearchParams`) search (350ms debounced + submit/clear), category filter, min/max INR price filters, backend sorting (`-created_at`, `price`, `-price`), loading/empty/error/retry states.
- **Product Detail (`src/pages/ProductDetailPage.jsx`):** Added `/products/:id` detail page rendering breadcrumbs, image, availability, pricing/discount, description, `specifications` table, `warranty`, `compatibility`, `usage_instructions`, invalid/404 handling, and a UI-only `"Add to Cart"` placeholder button.
- **Navbar, Footer, Styles & Routes:** Updated `Navbar.jsx` (Shop link, live Categories dropdown, AI Assistant link, Cart placeholder `0`, mobile toggle state, AuthContext user/Admin visibility), `Footer.jsx` (branding, links, support note, copyright), `global.css`, and `AppRoutes.jsx` (`/products`, `/products/:id`).

### Files Created
- `frontend/src/utils/formatters.js`
- `frontend/src/services/categoryService.js`, `frontend/src/services/productService.js`
- `frontend/src/components/common/ProductImage.jsx`, `frontend/src/components/storefront/ProductCard.jsx`
- `frontend/src/pages/ProductsPage.jsx`, `frontend/src/pages/ProductDetailPage.jsx`
- `frontend/src/test/storefront.test.jsx`

### Files Modified
- `frontend/src/pages/HomePage.jsx`, `frontend/src/components/layout/Navbar.jsx`, `frontend/src/components/layout/Footer.jsx`, `frontend/src/styles/global.css`, `frontend/src/routes/AppRoutes.jsx`, `frontend/src/test/auth.test.jsx`

### API Endpoints Integrated
- `GET /api/categories/` (active categories list)
- `GET /api/products/` (with `search`, `category`, `brand`, `min_price`, `max_price`, `ordering`)
- `GET /api/products/<id>/` (full product details)

### Verification Results
- **Frontend tests (`npm test` / `vitest run`):** Passed — `3` test files passed, `19` tests passed in `3.74s`:
  - `src/test/api.test.js` (`5` passed)
  - `src/test/auth.test.jsx` (`8` passed)
  - `src/test/storefront.test.jsx` (`6` passed): homepage sections/categories/products/footer/cart placeholder, catalog listing & broken-image fallback, search/category/price/sort & empty state reset, product detail/specs/404/cart placeholder, catalog API error retry handling, mobile nav toggle & role visibility.
- **Production build (`npm run build`):** Passed — `108` modules transformed in `375ms` (`dist/index.html` `0.42 kB`, `dist/assets/index-*.css` `231.47 kB`, `dist/assets/index-*.js` `444.31 kB`).
- **Backend checks (`backend/venv`):** `python manage.py check` passed (`0` issues); `python manage.py test products -v 2` passed (`11` tests in `11.681s`, `OK`); no backend files were modified.

---

## Phase 7.4.4 – Shopping Cart

### Changes Made
Implemented full database-backed Django REST Framework cart management and integrated live React shopping cart state, actions, and UI across the storefront:
- **Backend (`backend/cart/`):**
  - Created `Cart` (`OneToOneField` to `AUTH_USER_MODEL`) and `CartItem` (`ForeignKey` to `Cart` & `products.Product`, `quantity >= 1`, `UniqueConstraint(['cart', 'product'])`) with migration `cart/migrations/0001_initial.py`, admin registration (`CartAdmin`, `CartItemAdmin`), serializers, views, and URLs mounted at `/api/cart/`.
  - Implemented `GET /api/cart/`, `POST /api/cart/items/`, `PATCH /api/cart/items/<item_id>/`, `DELETE /api/cart/items/<item_id>/`, and `DELETE /api/cart/clear/` enforcing `IsAuthenticated`, `request.user` isolation, `transaction.atomic()` + `select_for_update()` stock checks, server-side `Decimal` pricing, rejection of inactive/out-of-stock/over-stock additions or updates, and availability evaluation (`is_available`, `availability_message`) excluding unavailable items from payable `subtotal`/`total` while preserving them visibly and summing all quantities in `total_items`.
- **Frontend (`frontend/src/`):**
  - Created `cartService.js`, `CartContext.jsx` (fetching on login/session restore, clearing on logout/user switches, deduplicating concurrent fetches), `useCart.js`, `CartPage.jsx` (`/cart`), and `src/test/cart.test.jsx`.
  - Updated `endpoints.js`, `App.jsx` (`CartProvider` nested inside `AuthProvider`), `AppRoutes.jsx` (protected `/cart` route), `Navbar.jsx` (live `totalItems` badge linking to `/cart`), `src/components/storefront/ProductCard.jsx` (quick 1-unit `"Add to Cart"` button with login redirect), and `ProductDetailPage.jsx` (bounded quantity selector `1..stock_quantity`, loading/success/stock-error feedback, login redirect-back).

### Files Created
- **Backend:** `backend/cart/__init__.py`, `backend/cart/apps.py`, `backend/cart/models.py`, `backend/cart/migrations/__init__.py`, `backend/cart/migrations/0001_initial.py`, `backend/cart/serializers.py`, `backend/cart/views.py`, `backend/cart/urls.py`, `backend/cart/admin.py`, `backend/cart/tests.py`
- **Frontend:** `frontend/src/services/cartService.js`, `frontend/src/context/CartContext.jsx`, `frontend/src/hooks/useCart.js`, `frontend/src/pages/CartPage.jsx`, `frontend/src/test/cart.test.jsx`

### Files Modified
- **Backend:** `backend/config/settings.py`, `backend/config/urls.py`
- **Frontend:** `frontend/src/services/endpoints.js`, `frontend/src/App.jsx`, `frontend/src/routes/AppRoutes.jsx`, `frontend/src/components/layout/Navbar.jsx`, `frontend/src/components/storefront/ProductCard.jsx`, `frontend/src/pages/ProductDetailPage.jsx`, `frontend/src/test/auth.test.jsx`, `frontend/src/test/storefront.test.jsx`

### Known Limitations
- **Authenticated carts only:** Guest visitors clicking `"Add to Cart"` or `/cart` are redirected to `/login` (`from` preserved); unauthenticated `localStorage` cart merging is not implemented.
- **Checkout placeholder:** `"Proceed to Checkout"` on `CartPage.jsx` is disabled when unavailable items exist and displays a Phase 7.4.5 placeholder notice when clicked; `total` equals `subtotal` (shipping, tax, and payment belong to future phases).
- **Mocked frontend tests:** Vitest cart tests run in `jsdom` with mocked API services rather than against a live browser/backend session.

### Verification Results
- **Backend (`backend/venv` against MySQL):**
  - `python manage.py makemigrations` / `migrate`: Applied `cart.0001_initial` (`OK`).
  - `python manage.py check`: Passed (`0` issues).
  - `python manage.py test -v 2 --noinput`: **109 passed** in `145.681s` (`OK`) (`accounts`: 10, `cart`: 8, `chatbot`: 54, `documents`: 26, `products`: 11).
- **Frontend (`frontend/`):**
  - `npm test` (`vitest run`): **4 test files passed, 25 tests passed** in `5.09s` (`api.test.js`: 5, `auth.test.jsx`: 8, `storefront.test.jsx`: 6, `cart.test.jsx`: 6).
  - `npm run build` (`vite build`): **112 modules transformed** in `498ms` (`dist/index.html` `0.42 kB`, `dist/assets/index-*.css` `231.47 kB`, `dist/assets/index-*.js` `456.39 kB`).

---

## Phase 7.4.5 – Checkout & Order Management

### Changes Made
Implemented complete address management, atomic database-backed checkout, duplicate-submission/idempotency protection, decoupled fulfillment/payment lifecycle, customer order tracking/cancellation, and admin order status management across `backend/orders/` and `frontend/`:
- **Backend (`backend/orders/`):**
  - Created `Address`, `Order` (with `user` `on_delete=PROTECT`, unique `(user, idempotency_key)`, decoupled `status` and `payment_status`, immutable `shipping_address` JSON snapshot, and `stock_deducted` flag), and `OrderItem` (preserving `product_name`, `product_brand`, `product_image`, `unit_price`, `quantity`, `line_total` snapshots with nullable `product` FK).
  - Implemented transaction-safe address CRUD (`/api/addresses/`, `/api/addresses/<id>/`) with user-row locking (`select_for_update()`), auto-defaulting the first address, single-default enforcement, and default promotion on delete.
  - Implemented atomic checkout (`POST /api/orders/`) supporting `address_id` or inline `shipping_address` (+ optional `save_address`), cart & deterministic ascending `Product` row locking (`order_by('id')`), server-side `Decimal` pricing, active product/category/stock validation, stock decrement, `idempotency_key` duplicate replay protection (`200 OK` replay), and post-commit cart clearing.
  - Implemented customer endpoints (`GET /api/orders/`, `GET /api/orders/<id>/`, `POST /api/orders/<id>/cancel/`) and admin endpoints (`GET /api/orders/admin/`, `GET /api/orders/admin/<id>/`, `PATCH /api/orders/admin/<id>/status/` with `IsStaffOrSuperUser`, status filtering, transition validation, and shared idempotent stock restoration via `_restore_order_stock()`).
- **Frontend (`frontend/src/`):**
  - Added `addressService.js`, `orderService.js`, and updated `endpoints.js`.
  - Built `ProfilePage.jsx` (replacing placeholder with account info + saved address CRUD), `CheckoutPage.jsx` (saved/inline address, save toggle, cart validation, COD option, double-click lock + `idempotency_key`, cart refresh on success, preservation on failure), `OrderConfirmationPage.jsx`, `OrdersPage.jsx`, and `OrderDetailPage.jsx` (historical receipt + eligible cancellation).
  - Updated `CartPage.jsx` (`Proceed to Checkout` -> `/checkout`), `Navbar.jsx` (`My Orders` link), `AppRoutes.jsx`, and `orders.test.jsx`.

### Files Created
- **Backend:** `backend/orders/__init__.py`, `backend/orders/apps.py`, `backend/orders/models.py`, `backend/orders/migrations/__init__.py`, `backend/orders/migrations/0001_initial.py`, `backend/orders/services.py`, `backend/orders/serializers.py`, `backend/orders/views.py`, `backend/orders/urls.py`, `backend/orders/admin.py`, `backend/orders/tests.py`
- **Frontend:** `frontend/src/services/addressService.js`, `frontend/src/services/orderService.js`, `frontend/src/pages/ProfilePage.jsx`, `frontend/src/pages/CheckoutPage.jsx`, `frontend/src/pages/OrderConfirmationPage.jsx`, `frontend/src/pages/OrdersPage.jsx`, `frontend/src/pages/OrderDetailPage.jsx`, `frontend/src/test/orders.test.jsx`

### Files Modified
- **Backend:** `backend/config/settings.py`, `backend/config/urls.py`
- **Frontend:** `frontend/src/services/endpoints.js`, `frontend/src/routes/AppRoutes.jsx`, `frontend/src/components/layout/Navbar.jsx`, `frontend/src/pages/CartPage.jsx`, `frontend/src/test/auth.test.jsx`, `frontend/src/test/cart.test.jsx`

### Known Limitations
- **COD / Deferred Payment Only:** Orders default to `status=PENDING` and `payment_status=PENDING` (`payment_method=COD`); Razorpay payment initiation, signature verification, and payment expiry jobs are deferred to a future phase.
- **No Shipping/Tax Rules Engine Yet:** `shipping_cost`, `tax_amount`, and `discount_amount` are calculated server-side as `0.00`.
- **Admin Order Management UI Deferred:** Backend admin order APIs (`/api/orders/admin/*`) are implemented and tested; dedicated React Admin Dashboard UI belongs to a later admin phase.
- **Mocked Frontend Tests:** Vitest tests run in `jsdom` with mocked service modules.

### Verification Results
- **Backend (`backend/venv` against MySQL):**
  - `python manage.py makemigrations` / `migrate`: Applied `orders.0001_initial` (`OK`).
  - `python manage.py check`: Passed (`0` issues).
  - `python manage.py test -v 2 --noinput`: **118 passed** in `125.422s` (`OK`) (`accounts`: 10, `cart`: 8, `chatbot`: 54, `documents`: 26, `orders`: 9 including threaded MySQL `ConcurrentOrderStockTests`, `products`: 11).
- **Frontend (`frontend/`):**
  - `npm test` (`vitest run`): **5 test files passed, 31 tests passed** in `6.50s` (`api.test.js`: 5, `auth.test.jsx`: 8, `storefront.test.jsx`: 6, `cart.test.jsx`: 6, `orders.test.jsx`: 6).
  - `npm run build` (`vite build`): **119 modules transformed** in `631ms` (`dist/index.html` `0.42 kB`, `dist/assets/index-8QRwsKAl.css` `231.47 kB`, `dist/assets/index-CaeJufqE.js` `492.71 kB`).

---

## Phase 7.4.6 – Admin Order Management UI

### Changes Made
Implemented additive backend admin order endpoints/serializers and built the staff-only React Admin Order Management UI:
- **Backend (`backend/orders/`):**
  - Added `AdminOrderSummaryView` (`GET /api/orders/admin/summary/` registered before `orders/admin/<int:order_id>/`) returning Django ORM `Count`/`Q` aggregates (`total_orders`, `pending_orders`, `confirmed_orders`, `processing_orders`, `shipped_orders`, `delivered_orders`, `cancelled_orders`) under `IsAuthenticated` + `IsStaffOrSuperUser`.
  - Extended `AdminOrderListView` (`GET /api/orders/admin/`) with `?search=` filtering across `order_number` and `user__username` combined cleanly with `?status=`.
  - Added `AdminOrderListSerializer` (exposing `customer_email`) and `AdminOrderDetailSerializer` (exposing `customer_email` and `allowed_transitions` directly from `ALLOWED_ADMIN_STATUS_TRANSITIONS`), keeping customer-facing `OrderListSerializer` and `OrderDetailSerializer` untouched so neither field appears in customer APIs.
- **Frontend (`frontend/src/`):**
  - Updated `endpoints.js` (`ADMIN_SUMMARY`) and `orderService.js` (`getAdminOrders`, `getAdminOrderSummary`, `getAdminOrderById`, `updateAdminOrderStatus`) without modifying customer order helpers.
  - Created `components/admin/OrderStatusBadge.jsx` and `components/admin/AdminOrderStats.jsx` (7 summary metric cards bound to backend summary counts regardless of active filters).
  - Created `pages/admin/AdminOrdersPage.jsx` (`/admin`, `/admin/orders`) with all-order summary stats, 300ms debounced search (`order_number` / username), status filtering, clear filters, refresh, responsive order table, loading/error/empty/retry states, and `View Details` navigation.
  - Created `pages/admin/AdminOrderDetailPage.jsx` (`/admin/orders/:id`) displaying order metadata, customer username/email, immutable shipping address snapshot, ordered items with `ProductImage`, full price breakdown with `formatPrice`, customer notes, server-driven `allowed_transitions`, explicit confirmation-guarded `Cancel Order` action, disabled controls during submission, and success/error feedback without payment status controls.
  - Updated `AppRoutes.jsx` (admin routes inside `ProtectedRoute requireAdmin`), `Navbar.jsx` (keeping `Admin` link active on `/admin` and `/admin/orders/:id`), `auth.test.jsx`, and added `src/test/adminOrders.test.jsx`.

### Files Created
- **Frontend:** `frontend/src/components/admin/AdminOrderStats.jsx`, `frontend/src/components/admin/OrderStatusBadge.jsx`, `frontend/src/pages/admin/AdminOrdersPage.jsx`, `frontend/src/pages/admin/AdminOrderDetailPage.jsx`, `frontend/src/test/adminOrders.test.jsx`

### Files Modified
- **Backend:** `backend/orders/serializers.py`, `backend/orders/views.py`, `backend/orders/urls.py`, `backend/orders/tests.py`
- **Frontend:** `frontend/src/services/endpoints.js`, `frontend/src/services/orderService.js`, `frontend/src/routes/AppRoutes.jsx`, `frontend/src/components/layout/Navbar.jsx`, `frontend/src/test/auth.test.jsx`

### Known Limitations
- **Unpaginated Admin Order List:** `GET /api/orders/admin/` returns all matching rows in a single response without pagination; server pagination should be added before large-scale production order volumes.
- **Orders Scope Only:** Admin routes currently cover order management; dedicated admin product, category, and knowledge-document management UIs belong to future phases.
- **Mocked Frontend Tests:** Vitest tests run in `jsdom` with mocked service modules.

### Verification Results
- **Backend (`backend/venv` against MySQL):**
  - `python manage.py check`: Passed (`0` issues).
  - `python manage.py test orders -v 2 --noinput`: **10 passed** in `14.352s` (`OK`).
  - `python manage.py test -v 2 --noinput`: **119 passed** in `113.709s` (`OK`) (`accounts`: 10, `cart`: 8, `chatbot`: 54, `documents`: 26, `orders`: 10, `products`: 11).
- **Frontend (`frontend/`):**
  - `npm test` (`vitest run`): **6 test files passed, 37 tests passed** in `6.50s` (`api.test.js`: 5, `auth.test.jsx`: 8, `storefront.test.jsx`: 6, `cart.test.jsx`: 6, `orders.test.jsx`: 6, `adminOrders.test.jsx`: 6).
  - `npm run build` (`vite build`): **123 modules transformed** in `612ms` (`dist/index.html` `0.42 kB`, `dist/assets/index-8QRwsKAl.css` `231.47 kB`, `dist/assets/index-EOzRjmFA.js` `510.01 kB`).

---

## Phase 7.4.7 – Admin Dashboard & Product/Category Management

### Changes Made
- **Backend (`backend/products/`, `backend/orders/`):**
  - Updated `Product.category` to `on_delete=models.PROTECT` (`products/migrations/0003_alter_product_category.py`) and added explicit dependency checks in `CategoryViewSet.destroy()` returning HTTP `400` when products belong to the category.
  - Enhanced `CategoryViewSet` (`product_count` annotation, `SearchFilter`, `OrderingFilter`, admin `?is_active=` filter) and `ProductViewSet` (admin `?is_active=`, `?low_stock=true`, sorting by `name` and `stock_quantity`); extended `CategorySummarySerializer` with `is_active`.
  - Added `AdminDashboardView` (`GET /api/orders/admin/dashboard/`) returning total/active/inactive products (enforcing `is_active=True` and `category__is_active=True`), category counts, total/pending orders, strictly `PAID` non-cancelled `total_revenue`, customer-available low-stock products (`stock_quantity <= 5`), recent orders, and `sales_overview`.
- **Frontend (`frontend/src/`):**
  - Updated `api.js` (stripping JSON `Content-Type` on `FormData`), `formatters.js` (preserving `blob:` and `data:` preview URLs), `endpoints.js` (`ADMIN_DASHBOARD`, `CATEGORIES_UPDATED_EVENT`), `categoryService.js`, `productService.js`, `orderService.js`, and `Navbar.jsx` (refreshing categories via custom event on category mutations).
  - Added `AdminSectionNav.jsx`, `AdminDashboardPage.jsx` (`/admin`), `AdminCategoriesPage.jsx` (`/admin/categories`), `CategoryFormModal.jsx`, `AdminProductsPage.jsx` (`/admin/products`), `ProductFormModal.jsx` (specifications editor, empty stock guard, scrollable Bootstrap modal layout), updated `AdminOrdersPage.jsx` and `AdminOrderDetailPage.jsx`, and added `adminCatalogDashboard.test.jsx` + `formatters.test.js`.

---

## Phase 7.5.1 & 7.5.2 – AI Assistant Backend Audit & Frontend Integration *(Pending Manual Browser Testing)*

### Changes Made
- **Phase 7.5.1 Audit:** Audited `backend/chatbot/`, `backend/services/`, and `frontend/` AI Assistant readiness with zero production code changes.
- **Backend Tests (`backend/chatbot/tests_api.py`):** Added 3 HTTP-layer tests covering blank/whitespace/missing/oversized (`> 2000`) message rejection, `200 OK` no-context fallback persistence (`has_context=False`, `sources=[]`), and multi-turn product switching inside general conversations without modifying production RAG logic.
- **Frontend (`frontend/src/`):**
  - Created `services/chatbotService.js` (`sendChatMessage` with `CHAT_REQUEST_TIMEOUT_MS = 60000`, `getConversations`, `getConversationById`, `deleteConversation`) enforcing `{ message }`, `{ product_id, message }` for new product chats, and `{ conversation_id, message }` (never passing `product_id`) for existing conversations.
  - Created `components/assistant/ConversationSidebar.jsx`, `components/assistant/ChatMessageList.jsx`, and `pages/AssistantPage.jsx` replacing the `/assistant` placeholder in `AppRoutes.jsx`.
  - Updated `ProductDetailPage.jsx` (`Ask AI About Product Knowledge` navigates to `/assistant?product=<id>`).
  - Created `test/chatbotService.test.js` and `test/assistant.test.jsx`, and updated `test/auth.test.jsx` to mock `chatbotService`.

### Known Limitations
- **Manual Browser Testing Pending:** Phase 7.4.7 modal scroll fix and Phase 7.5.2 AI Assistant UI have been verified in `jsdom` with mocked API calls; end-to-end manual browser testing against live Django + MySQL + Gemini remains pending before final sign-off.
- **Deferred Assistant Features:** Conversation renaming (`PATCH`), SSE/WebSocket streaming, and conversation/message pagination are not implemented in Phase 7.5.2.
- **Vite Bundle Size Warning:** Single client JS bundle (`570.16 kB`) exceeds Vite's 500 kB advisory threshold.

### Verification Results
- **Backend (`backend/venv` against MySQL):**
  - `python manage.py check`: Passed (`0` issues).
  - `python manage.py test chatbot -v 2 --noinput`: **57 passed** in `29.399s` (`OK`).
  - `python manage.py test -v 2 --noinput`: **125 passed** in `116.728s` (`OK`).
- **Frontend (`frontend/`):**
  - `npm test` (`vitest run`): **10 test files passed, 55 tests passed** in `9.94s`.
  - `npm run build` (`vite build`): **133 modules transformed** in `532ms` (`dist/index.html` `0.42 kB`, `dist/assets/index-B4Qg3WB4.css` `231.78 kB`, `dist/assets/index-CqpngePV.js` `570.16 kB`).

---

## Phase 7.5.2 (Targeted Hotfix) – AI Assistant Timeout & Embedding Cache Hardening

### Changes Made
- **Gemini Request Timeout & Retry Budget (`backend/services/gemini_service.py`):**
  - Added `DEFAULT_REQUEST_TIMEOUT_SECONDS = 35.0`, `MAX_TOTAL_GENERATION_SECONDS = 45.0`, and `MIN_RETRY_REMAINING_SECONDS = 2.0`, plus optional `timeout` validation in `generate_text()`.
  - Passed finite per-attempt `timeout` directly to `active_client.interactions.create(**attempt_kwargs)` so SDK continuation/transport calls have an explicit deadline.
  - Enforced the overall `45.0s` wall-clock budget around transient HTTP 503 retries so SDK internal retries and app retries cannot stack past the frontend's `60s` timeout, while keeping timeout errors (`APITimeoutError`, `ContinuationTimeoutError`) non-retried and mapped to `GeminiNetworkError`.
- **Local Embedding Cache Loading (`backend/services/embedding_service.py`):**
  - Updated `get_embedding_model()` to attempt `SentenceTransformer(target_name, local_files_only=True)` first to skip Hugging Face Hub network checks when weights are already cached, falling back to `SentenceTransformer(target_name)` if uncached while preserving thread-safe singleton caching.
- **Mocked Unit Tests (`backend/chatbot/tests.py`, `backend/documents/tests_indexing.py`):**
  - Updated `test_generate_text_uses_interactions_api_and_returns_text` and added tests for custom/invalid timeouts, `APITimeoutError` / `ContinuationTimeoutError` non-retry mapping, and 503 retry termination when `MAX_TOTAL_GENERATION_SECONDS` is exhausted (`chatbot.tests.GeminiServiceTests`: 20 tests total).
  - Updated `test_model_is_loaded_once_and_cached` for `local_files_only=True` and added fallback + failure tests (`test_model_falls_back_to_download_when_not_cached`, `test_model_raises_embedding_error_when_cache_and_fallback_fail`).

### Files Modified
- **Backend:** `backend/services/gemini_service.py`, `backend/services/embedding_service.py`, `backend/chatbot/tests.py`, `backend/documents/tests_indexing.py`

### Verification Results
- **Backend (`backend/venv` against MySQL):**
  - `python manage.py check`: Passed (`0` issues).
  - `python manage.py test chatbot documents.tests_indexing -v 2 --noinput`: **78 passed** in `36.377s` (`OK`).
  - `python manage.py test -v 2 --noinput`: **130 passed** in `90.422s` (`OK`).
  - Sandboxed offline embedding check: `Cold cached load: 11.82s, encode: 0.017s, dims: 384`.
- **Frontend (`frontend/`):** Unmodified since Phase 7.5.2 verification above (`55/55` Vitest tests, `vite build` passed prior to this backend-only hotfix).

---

## Phase 7.5.2 (Latency Optimization) – Gemini `generation_config` & HTTP 504 Timeout Mapping

### Changes Made
- **Interactions Latency & Output Bounds (`backend/services/gemini_service.py`):**
  - Verified `GenerationConfig` against `google-genai==3.9.0` and configured default `generation_config={'thinking_level': 'minimal', 'max_output_tokens': 1024}` (`DEFAULT_THINKING_LEVEL = 'minimal'`, `DEFAULT_MAX_OUTPUT_TOKENS = 1024`, validated via `ALLOWED_THINKING_LEVELS`) on `active_client.interactions.create()`, with optional per-call overrides in `generate_text()`.
  - Added `GeminiTimeoutError(GeminiNetworkError)` so confirmed timeout failures (`APITimeoutError`, `ContinuationTimeoutError`, `httpx2.TimeoutException` / `ReadTimeout`, `requests.Timeout`, `TimeoutError`, and overall wall-clock budget exhaustion) map cleanly while preserving `GeminiNetworkError` backwards compatibility.
  - Preserved the configured model (`gemini-4-hydrogen`), `35.0s` per-call timeout, `45.0s` overall budget, RAG prompts, ChromaDB `MIN_SIMILARITY_SCORE = 0.18`, contextual retrieval, and source citation behavior.
- **Gateway Timeout HTTP Status (`backend/chatbot/views.py`):**
  - Mapped `GeminiTimeoutError` in `ChatView.post()` to **HTTP `504 Gateway Timeout`** (`"The AI assistant timed out while generating a response. Please try again."`), leaving non-timeout `GeminiNetworkError`, `GeminiServiceError`, `GeminiRateLimitError` (`429`), and `RAGValidationError` (`400`) mappings unchanged.
- **Mocked Unit & API Tests (`backend/chatbot/tests.py`, `backend/chatbot/tests_api.py`):**
  - Cleaned up `GeminiServiceTests` and added tests verifying default/override `generation_config` (`thinking_level`, `max_output_tokens`), invalid configuration rejection, and `GeminiTimeoutError` non-retry mapping across `APITimeoutError`, `ContinuationTimeoutError`, and `httpx2.ReadTimeout`.
  - Updated `ChatbotAPITests.test_rag_errors_handled_safely_without_storing_orphan_messages` to verify both HTTP `504` (`GeminiTimeoutError`) and HTTP `503` (`GeminiNetworkError`) without orphan persistence.

### Files Modified
- **Backend:** `backend/services/gemini_service.py`, `backend/chatbot/views.py`, `backend/chatbot/tests.py`, `backend/chatbot/tests_api.py`

### Verification Results
- **Backend (`backend/venv` against MySQL):**
  - `python manage.py check`: Passed (`0` issues).
  - `python manage.py test chatbot -v 2 --noinput`: **61 passed** in `22.676s` (`OK`).
  - `python manage.py test -v 2 --noinput`: **131 passed** in `92.755s` (`OK`).
- **Frontend (`frontend/`):** Unmodified (`55/55` Vitest tests, `vite build` passed prior to backend-only hotfixes).

---

## Phase 7.5.2 (Error Handling & Retry Fix) – Gemini Classification & Single-Layer Retries

### Changes Made
- **Accurate Error Classification (`backend/services/gemini_service.py`):**
  - Added `_extract_error_field()` and `_extract_status_code_and_api_status()` (with `_CODE_TO_API_STATUS`) to extract both flat attributes and nested `body['error']` / `details['error']` fields (`code`, `status`).
  - Classified `RESOURCE_EXHAUSTED` / `429` as `GeminiRateLimitError`, `408` / `504` / `DEADLINE_EXCEEDED` as `GeminiTimeoutError`, nested `UNAVAILABLE` / `503` as transient 503 `GeminiServiceError`, and `401` / `403` / `UNAUTHENTICATED` / `PERMISSION_DENIED` as `GeminiAuthenticationError`.
  - Added `_raise_for_interaction_errors()` so errors inside `interaction.errors` payloads are classified (`GeminiRateLimitError`, `GeminiTimeoutError`, `GeminiAuthenticationError`) before falling back to `GeminiServiceError`.
- **Single-Layer Bounded Retries (`backend/services/gemini_service.py`):**
  - Added `_disable_sdk_retries()` (setting `sdk_configuration.retry_config = RetryConfig('none', None, False, max_retries=0)` on real `genai.Client` instances) inside `get_gemini_client()` and `generate_text()` so Interactions SDK retries no longer stack with application retries or retry HTTP `429`.
  - Updated the retry sleep guard in `generate_text()` to skip sleeping and fail fast if `Retry-After` exceeds `MAX_RETRY_DELAY_SECONDS` (`15.0s`) or remaining generation budget (`MAX_TOTAL_GENERATION_SECONDS = 45.0` minus `MIN_RETRY_REMAINING_SECONDS = 2.0`).
- **Regression Tests (`backend/chatbot/tests.py`, `backend/chatbot/tests_api.py`):**
  - Added unit tests for HTTP `408`/`504`/`DEADLINE_EXCEEDED`, nested `RESOURCE_EXHAUSTED`, nested `UNAVAILABLE` + legacy `genai_errors.ServerError(503)`, skipped long `Retry-After`, `interaction.errors` payload classification, `ContinuationInterruptedError` cause unwrapping, HTTP `403`, and real `genai.Client` + `httpx2.MockTransport` single-attempt `429` / 3-attempt `503` verification.
  - Extended `ChatbotAPITests.test_rag_errors_handled_safely_without_storing_orphan_messages` to explicitly verify `GeminiConfigurationError` (`503`) and `GeminiServiceError` (`503`) alongside `400`/`429`/`504`/`503`.

### Files Modified
- **Backend:** `backend/services/gemini_service.py`, `backend/chatbot/tests.py`, `backend/chatbot/tests_api.py`

### Verification Results
- **Backend (`backend/venv` against MySQL):**
  - `python manage.py check`: Passed (`0` issues).
  - `python manage.py test chatbot -v 2 --noinput`: **69 passed** in `25.209s` (`OK`).
  - `python manage.py test -v 2 --noinput`: **139 passed** in `100.996s` (`OK`).
- **Frontend (`frontend/`):** Unmodified (`55/55` Vitest tests, `vite build` passed prior to backend-only hotfixes).

---

## Phase 7.5.2 (Diagnostic Logging) & Phase 7.5.3 – Admin Document Management *(Pending Manual Browser Testing)*

### Changes Made
- **Sanitized Diagnostic Logging (`backend/services/gemini_service.py`, `backend/chatbot/views.py`, `backend/chatbot/tests_api.py`):**
  - Added optional safe upstream metadata fields (`upstream_status_code`, `upstream_api_status`, `upstream_exception_class`) to `GeminiServiceError` without exposing prompts, keys, headers, customer messages, or response bodies.
  - Added `_log_chat_failure()` (`chatbot.views` `WARNING` logger) across `RAGRetrievalError`, `GeminiRateLimitError`, `GeminiAuthenticationError`/`GeminiConfigurationError`, `GeminiTimeoutError`, and `GeminiNetworkError`/`GeminiServiceError`.
  - Added `test_diagnostic_logging_records_safe_metadata_without_sensitive_data`.
- **Admin Document Management (`frontend/src/`):**
  - Reused existing backend `/api/documents/` endpoints (`DocumentViewSet`: list, multipart upload+extract, detail with `extracted_text`, `index`, `reindex`, `index-status`, and `destroy`) with zero backend modifications needed.
  - Created `services/documentService.js` (`getDocuments`, `getDocumentById`, `uploadDocument`, `indexDocument`, `reindexDocument`, `getDocumentIndexStatus`, `deleteDocument`) and shared `formatDateTime` helper in `utils/formatters.js`.
  - Created `components/admin/DocumentStatusBadge.jsx`, `components/admin/DocumentUploadModal.jsx` (validating required product, title, `.pdf`/`.txt` extension, non-empty, `<= 10 MB`), and `components/admin/DocumentDetailModal.jsx` (metadata, extraction/indexing errors, extracted text preview, refresh status & index/retry actions).
  - Created `pages/admin/AdminDocumentsPage.jsx` (`/admin/documents`) with summary metrics, search/filter controls, upload workflow without auto-indexing, explicit indexing/retrying/refresh status actions with duplicate-submit guards, inline delete confirmation, and loading/empty/error states.
  - Updated `components/admin/AdminSectionNav.jsx` (`Documents` nav link) and `routes/AppRoutes.jsx` (`/admin/documents` under `ProtectedRoute requireAdmin`).
  - Added `frontend/src/test/adminDocuments.test.jsx` (6 tests covering admin-only access, listing/search/filters, upload validation & upload without auto-indexing, server upload error display, indexing/retry indexing/details preview, and confirmation-guarded deletion).

### Files Created
- **Frontend:** `frontend/src/services/documentService.js`, `frontend/src/components/admin/DocumentStatusBadge.jsx`, `frontend/src/components/admin/DocumentUploadModal.jsx`, `frontend/src/components/admin/DocumentDetailModal.jsx`, `frontend/src/pages/admin/AdminDocumentsPage.jsx`, `frontend/src/test/adminDocuments.test.jsx`

### Files Modified
- **Backend (Diagnostic Logging):** `backend/services/gemini_service.py`, `backend/chatbot/views.py`, `backend/chatbot/tests_api.py`
- **Frontend (Phase 7.5.3):** `frontend/src/utils/formatters.js`, `frontend/src/components/admin/AdminSectionNav.jsx`, `frontend/src/routes/AppRoutes.jsx`

### Known Limitations
- **Manual Browser Testing Pending:** `/admin/documents` upload, extraction, ChromaDB indexing, and delete workflows are verified with mocked `documentService` calls in Vitest (`jsdom`); live manual browser verification against Django + MySQL + ChromaDB remains pending.
- **Client-Side Search & Filter:** `GET /api/documents/` returns all documents in one response; search and filtering execute client-side on `AdminDocumentsPage` without pagination.
- **No Text Re-extraction or Document Replacement Endpoint:** Re-uploading replaces nothing in place (`DocumentViewSet` has no `PATCH`/`PUT`); updating a file requires deleting and re-uploading it.

### Verification Results
- **Backend (`backend/venv` against MySQL):**
  - `python manage.py check`: Passed (`0` issues).
  - `python manage.py test documents -v 2 --noinput`: **28 passed** in `22.030s` (`OK`).
  - `python manage.py test -v 2 --noinput`: **140 passed** in `82.502s` (`OK`).
- **Frontend (`frontend/`):**
  - `npm test` (`vitest run`): **11 test files passed, 61 tests passed** in `10.63s`.
  - `npm run build` (`vite build`): **138 modules transformed** in `712ms` (`dist/index.html` `0.42 kB`, `dist/assets/index-B4Qg3WB4.css` `231.78 kB`, `dist/assets/index-DkqcMMi9.js` `595.16 kB`).

---

## Phase 7.5.4 (Step 1) – Backend End-to-End Pipeline Integration Tests *(In Progress)*

### Changes Made
- **Backend E2E HTTP Pipeline (`backend/chatbot/tests_e2e.py`):**
  - Created `ChatbotEndToEndPipelineTests` exercising full Django `APIClient` workflows from document upload (`POST /api/documents/`) and explicit ChromaDB indexing (`POST /api/documents/<id>/index/`) to RAG chat (`POST /api/chatbot/chat/`) and conversation retrieval (`GET /api/chatbot/conversations/<id>/`) using isolated temporary `private_documents` storage, temporary `VECTOR_STORE_DIR` ChromaDB persistence, `FakeSentenceTransformer`, and mocked Gemini generation only (no `search_knowledge_base` mocking and zero live Gemini requests):
    1. **PDF Upload, Extraction, Indexing & Citations:** Uploads a 3-page PDF, verifies `COMPLETED` status, `page_count=3`, real ChromaDB page metadata (`[1, 2, 3]`), product-scoped retrieval, and Page 2 source citations.
    2. **Contextual Follow-up & Persistence:** Verifies multi-turn contextual query enhancement (`Samsung Galaxy S24: How fast does it charge?`), persisted `<conversation_history>`, unchanged `<current_question>`, and chronological 4-message DB history.
    3. **Product Isolation, Invalid Switch & Deactivation:** Indexes documents for multiple products, proves product-scoped retrieval never leaks other product chunks into `<retrieved_context>`, verifies invalid product switching returns `HTTP 400`, and verifies deactivating a product or category blocks requests cleanly without orphan messages.
    4. **Document Deletion:** Deletes an indexed document via `DELETE /api/documents/<id>/`, confirms ChromaDB chunk cleanup (`[]`), and verifies subsequent chat requests return `has_context=False` without calling Gemini.
    5. **Prompt-Injection Isolation:** Uploads TXT containing malicious instructions, verifies uploaded instructions remain enclosed inside `<retrieved_context><document_chunk>` and prior malicious turns remain inside `<conversation_history>`, isolated from `<current_question>`.
    6. **Empty & Whitespace Gemini Output:** Verifies both direct `generate_text()` classification (`GeminiServiceError`, `EMPTY_OUTPUT_TEXT`) and full HTTP `503` response + sanitized diagnostic logs + zero orphan `Conversation`/`Message` rows when Gemini returns `''` or `'   \n\t  '`.

### Files Created
- **Backend:** `backend/chatbot/tests_e2e.py`

### Remaining Gaps in Phase 7.5.4
- Frontend integration tests for HTTP `504`, `400`, `404`, `has_context=False`, and invalid/missing `?product=` error states in `assistant.test.jsx` remain pending.
- Live manual browser + Gemini verification against the running stack remains pending.

### Verification Results
- **Backend (`backend/venv` against MySQL):**
  - `python manage.py check`: Passed (`0` issues).
  - `python manage.py test chatbot.tests_e2e -v 2 --noinput`: **6 passed** in `19.096s` (`OK`).
  - `python manage.py test chatbot documents -v 2 --noinput`: **104 passed** in `50.459s` (`OK`).
  - `python manage.py test -v 2 --noinput`: **146 passed** in `88.327s` (`OK`).

---

## Phase 7.5.4 (Config Fix) – Gemini Thinking Level (`minimal` -> `low`) *(Phase 7.5.4 Still In Progress)*

### Changes Made
- **Thinking Level Fix (`backend/services/gemini_service.py`):**
  - Updated `DEFAULT_THINKING_LEVEL` from `'minimal'` to `'low'` so `gemini-4-hydrogen` (`interactions.create()`) no longer fails with HTTP `400 INVALID_ARGUMENT` (`Thinking level THINKING_LEVEL_MINIMAL is not supported for this model`), while keeping `max_output_tokens = 1024`, timeouts (`35.0s`/`45.0s`), retries, error classification, and RAG logic intact.
- **Unit Test Updates (`backend/chatbot/tests.py`):**
  - Updated `test_generate_text_uses_interactions_api_and_returns_text` to assert `'thinking_level': 'low'` and verify `'minimal'` is not sent for `gemini-4-hydrogen`.
  - Updated `test_generation_config_defaults_overrides_and_validation` to verify custom `thinking_level='medium'` override alongside invalid input rejection.

### Files Modified
- **Backend:** `backend/services/gemini_service.py`, `backend/chatbot/tests.py`

### Verification Results
- **Backend (`backend/venv` against MySQL):**
  - `python manage.py check`: Passed (`0` issues).
  - `python manage.py test chatbot -v 2 --noinput`: **76 passed** in `37.025s` (`OK`).
  - `python manage.py test -v 2 --noinput`: **146 passed** in `88.235s` (`OK`).

---

## Phase 7.5.4 (Step 2) – Frontend AI Assistant Integration Tests *(Phase 7.5.4 Still In Progress)*

### Changes Made
- **Product Context Guard & 504 Normalization (`frontend/src/pages/AssistantPage.jsx`):**
  - Added `hasUnresolvedProductContext` to disable the chat input/Send button and prevent `handleFormSubmit()` / `handleTextareaKeyDown()` from silently starting an unscoped general conversation when `?product=` is invalid, loading, or failed to resolve (replaced `Dismiss` banner action with explicit `Switch to General Chat`).
  - Added explicit `status === 504` branch in `formatChatError()` preserving backend timeout messages or showing a clear timeout prompt with `canRetry: true`.
- **Frontend Integration Tests (`frontend/src/test/assistant.test.jsx`):**
  - Added 5 regression tests covering HTTP `504` retry recovery, non-retryable HTTP `400` validation preserving user input, HTTP `404` clearing active conversation ID and allowing a new conversation, `has_context: false` fallback display without an empty Sources section, and invalid (`?product=abc`) / unavailable (`?product=999`) query parameter guards with explicit `Switch to General Chat` recovery.

### Files Modified
- **Frontend:** `frontend/src/pages/AssistantPage.jsx`, `frontend/src/test/assistant.test.jsx`

### Remaining Manual Verification Requirements
- Live end-to-end browser verification against the running Django + MySQL + ChromaDB + Vite stack covering `/admin/documents` upload/index, `/products/:id` -> `/assistant?product=<id>`, live `thinking_level='low'` Gemini answers, citations, and sanitized `chatbot.views` logs.

### Verification Results
- **Frontend (`frontend/`):**
  - `npx vitest run src/test/assistant.test.jsx src/test/chatbotService.test.js`: **2 test files passed, 14 tests passed** in `4.79s`.
  - `npm test` (`vitest run`): **11 test files passed, 66 tests passed** in `9.18s`.
  - `npm run build` (`vite build`): **138 modules transformed** in `406ms` (`dist/index.html` `0.42 kB`, `dist/assets/index-B4Qg3WB4.css` `231.78 kB`, `dist/assets/index-CA4Fn1Os.js` `595.54 kB`).

---

## UI Redesign Audit & UI Phase 1 – Design System Tokens & Shared Primitives

### Changes Made
- **UI/UX Audit (Audit-Only):** Evaluated all 11 frontend pages (`HomePage`, `ProductsPage`, `ProductDetailPage`, `CartPage`, `CheckoutPage`, `LoginPage`/`RegisterPage`, `AssistantPage`, `OrdersPage`/`OrderDetailPage`, `AdminDashboardPage`, `AdminProductsPage`, `AdminDocumentsPage`) and shared components, identifying Bootstrap-template visual gaps, `nexacart-category-media-box` (`140px`) thumbnail stretching in narrow tables/lists, inconsistent order status badges, and developer-phase placeholder copy.
- **Global Design System (`frontend/index.html`, `frontend/src/styles/global.css`):**
  - Added `Plus Jakarta Sans` Google Fonts link with automatic fallback to `system-ui` stack.
  - Defined Slate + Indigo + Sky Blue color palette (`--nxc-primary: #4F46E5`, `--nxc-primary-hover: #4338CA`, `--nxc-primary-soft: #EEF2FF`, `--nxc-accent: #0EA5E9`, `--nxc-dark: #0F172A`, `--nxc-bg: #F8FAFC`, `--nxc-surface: #FFFFFF`, `--nxc-surface-muted: #F1F5F9`, `--nxc-border: #E2E8F0`, `--nxc-text: #1E293B`, `--nxc-text-muted: #64748B`, `--nxc-success: #059669`, `--nxc-warning: #D97706`, `--nxc-danger: #DC2626`), typography scale, spacing, radii, shadows, transitions, focus-visible rings, `.nxc-btn*` / `.nxc-card*` / `.nxc-input` / `.nxc-badge*` classes, skeleton shimmer keyframes, `overflow-x: clip`, and `prefers-reduced-motion` support while aliasing legacy `--nexacart-*` variables.
- **Shared Common Components (`frontend/src/components/common/`):**
  - `ProductImage.jsx`: Added `size` presets (`card`, `category`, `detail`, `thumb-sm` `48px x 48px`, `thumb-md` `88px x 88px`) preserving `object-fit: contain`, existing `heightClass` usage, fallback SVG, and error handling.
  - `Icons.jsx`: Added 15 reusable inline SVG icon components (`CartIcon`, `SearchIcon`, `UserIcon`, `MenuIcon`, `SparklesIcon`, `EyeIcon`, `EyeOffIcon`, `CheckIcon`, `WarningIcon`, `TrashIcon`, `EditIcon`, `UploadIcon`, `ChevronIcon`, `CloseIcon`, `PackageIcon`) with zero dependencies and decorative/meaningful ARIA support.
  - `Skeletons.jsx`: Added `SkeletonBlock`, `SkeletonText`, `ProductCardSkeleton`, `CategoryCardSkeleton`, `ProductGridSkeleton`, and `CategoryGridSkeleton` matching card/grid dimensions with accessible `role="status"` labels.
  - `PageHeader.jsx`: Extended API with optional `eyebrow`, `breadcrumbs` / `breadcrumbSlot`, `description`, and `actions` while preserving `title`, `subtitle`, and `badge` compatibility.
- **Unit Tests (`frontend/src/test/designSystem.test.jsx`):** Added 6 unit tests covering `ProductImage` presets & fallbacks, `PageHeader` compatibility & new props, all 15 SVG icons, and skeleton components.

### Files Created
- **Frontend:** `frontend/src/components/common/Icons.jsx`, `frontend/src/components/common/Skeletons.jsx`, `frontend/src/test/designSystem.test.jsx`

### Files Modified
- **Frontend:** `frontend/index.html`, `frontend/src/styles/global.css`, `frontend/src/components/common/ProductImage.jsx`, `frontend/src/components/common/PageHeader.jsx`

### Scope Notes
- UI Phase 1 only: Homepage, Navbar, Footer, ProductCard, customer pages, Admin portal pages, backend code, and package dependencies remain untouched. UI Phase 2 awaits approval.

### Verification Results
- **Frontend (`frontend/`):**
  - `npm test` (`vitest run`): **12 test files passed, 72 tests passed** in `13.75s` (`api.test.js`: 5, `formatters.test.js`: 3, `designSystem.test.jsx`: 6, `auth.test.jsx`: 8, `storefront.test.jsx`: 6, `cart.test.jsx`: 6, `orders.test.jsx`: 6, `adminOrders.test.jsx`: 6, `adminCatalogDashboard.test.jsx`: 6, `adminDocuments.test.jsx`: 6, `assistant.test.jsx`: 10, `chatbotService.test.js`: 4).
  - `npm run build` (`vite build`): **138 modules transformed** in `439ms` (`dist/index.html` `0.71 kB`, `dist/assets/index-DeCoK51g.css` `239.43 kB`, `dist/assets/index-CRNO2UzH.js` `596.71 kB`).

---

## UI Phase 2A – Navbar, Footer & Homepage Redesign

### Changes Made
- **Navbar Redesign (`frontend/src/components/layout/Navbar.jsx`, `frontend/src/styles/global.css`):**
  - Applied dark-slate translucent `.nxc-navbar` bar, geometric inline SVG logo mark (`.nxc-brand-mark`), `Home`, `Shop`, React-controlled `Categories` dropdown, `AI Assistant` (`SparklesIcon`), integrated desktop quick-search bar submitting to `/products?search=...`, live Cart count badge (`CartIcon`), Guest Login/Register CTAs, and Account dropdown (`UserIcon`, username, optional `Admin` badge, `Signed in as <email>`, `My Orders`, `Profile`, `Admin Portal`, `Logout`) plus mobile menu toggle (`MenuIcon` / `CloseIcon`) with outside-click and Escape closing.
- **Footer Redesign (`frontend/src/components/layout/Footer.jsx`, `frontend/src/styles/global.css`):**
  - Implemented 4-column dark-slate `.nxc-footer` with brand mark, customer trust points (`Verified Product Documentation`, `Cash on Delivery (COD) Available`), Shop navigation, Customer Account links, and AI Product Assistant CTA while removing developer technology notes.
- **Homepage Redesign (`frontend/src/pages/HomePage.jsx`, `frontend/src/styles/global.css`):**
  - Implemented `.nxc-hero-banner` slate-indigo gradient hero with factual trust indicators and `"Why Shop With NexaCart"` feature panel, `CategoryGridSkeleton` / 2-line clamped category cards (`nxc-line-clamp-2`) using `ProductImage size="category"`, `ProductGridSkeleton` / existing `ProductCard` Latest Arrivals, and `.nxc-ai-promo` AI Assistant promotional banner.
- **Tests (`frontend/src/test/storefront.test.jsx`):**
  - Added integration test verifying desktop navbar search navigation (`/products?search=...`), user account dropdown toggle (`aria-expanded`), and customer footer links.

### Files Modified
- **Frontend:** `frontend/src/styles/global.css`, `frontend/src/components/layout/Navbar.jsx`, `frontend/src/components/layout/Footer.jsx`, `frontend/src/pages/HomePage.jsx`, `frontend/src/test/storefront.test.jsx`

### Scope Notes
- UI Phase 2A only: `ProductsPage.jsx`, `ProductCard.jsx`, `ProductDetailPage.jsx`, Cart/Checkout/Orders/Admin pages, backend code, and npm dependencies remain untouched. UI Phase 2B awaits approval.
- Live headless Chrome viewport inspection (`1440x900`, `768x1024`, `375x812`) on `http://localhost:4173/` was blocked because Chrome remote debugging (`DevToolsActivePort`) was inactive; preview server was terminated cleanly after the failed connection.

### Verification Results
- **Frontend (`frontend/`):**
  - `npm test` (`vitest run`): **12 test files passed, 73 tests passed** in `13.17s`.
  - `npm run build` (`vite build`): **140 modules transformed** in `439ms` (`dist/index.html` `0.71 kB`, `dist/assets/index-DBwunkMZ.css` `244.10 kB`, `dist/assets/index-uxptIz4S.js` `607.34 kB`).

---

## UI Phase 2B – Product Card, Catalog & Product Details Redesign

### Changes Made
- **Design System & Media Ratio (`frontend/src/styles/global.css`):**
  - Updated `.nxc-media-card` / `.nexacart-media-box` to uniform `aspect-ratio: 4 / 3` (`height: auto`) with `object-fit: contain`.
  - Added `.nxc-product-card`, `.nxc-product-media-wrap`, top-left `.nxc-card-badge-discount`, top-right `.nxc-card-badge-stock`, 2-line `.nxc-product-title`, `.nxc-savings-text`, `.nxc-filter-toolbar`, `.nxc-filter-chip`, `.nxc-detail-gallery`, `.nxc-buy-box`, `.nxc-qty-stepper` / `.nxc-qty-btn` / `.nxc-qty-input`, and `.nxc-spec-list` / `.nxc-spec-row` styles with reduced-motion handling.
- **Product Card (`frontend/src/components/storefront/ProductCard.jsx`):**
  - Redesigned with white card surface, hover lift + image zoom, overlay discount (`% off`) and stock (`In Stock` / `Out of Stock`) pills, uniform `4:3` image container, uppercase brand & category eyebrow, 2-line title link, INR price + strikethrough MRP + savings callout, subtle inline `View Details` link, and one prominent `Add to Cart` CTA.
- **Product Listing (`frontend/src/pages/ProductsPage.jsx`):**
  - Upgraded header to `PageHeader` (`eyebrow`, live product count pill), organized `.nxc-filter-toolbar` with mobile `Filter & Sort` collapsible toggle, removable `.nxc-filter-chip` active filter pills, `ProductGridSkeleton` loading state, error retry, and refined empty state while preserving URL query params (`search`, `category`, `min_price`, `max_price`, `ordering`).
- **Product Details (`frontend/src/pages/ProductDetailPage.jsx`):**
  - Added skeleton loading layout (`SkeletonBlock` / `SkeletonText`), `.nxc-detail-gallery` (`ProductImage size="detail"`), `.nxc-buy-box` (MRP, discount, savings, touch-friendly `40px` quantity stepper, `Add to Cart`, distinctive `Ask NexaCart AI` CTA linking to `/assistant?product=<id>`), `.nxc-spec-list` `<dl>` key-value rows replacing `table-striped`, and structured Warranty, Compatibility & Usage cards.
- **Tests (`frontend/src/test/storefront.test.jsx`):**
  - Added Phase 2B storefront integration test verifying card savings/discount, disabled out-of-stock CTA, mobile filter toggle, removable category filter chip, Buy Box savings, `Ask NexaCart AI` link, and technical specifications heading.

### Files Modified
- **Frontend:** `frontend/src/styles/global.css`, `frontend/src/components/storefront/ProductCard.jsx`, `frontend/src/pages/ProductsPage.jsx`, `frontend/src/pages/ProductDetailPage.jsx`, `frontend/src/test/storefront.test.jsx`

### Scope Notes
- UI Phase 2B only: CartPage, CheckoutPage, Orders pages, Auth pages, AI Assistant page, Admin pages, backend code, and npm dependencies remain untouched. UI Phase 3 awaits approval.
- Live headless Chrome viewport inspection (`1440px`, `1024px`, `768px`, `375px`) was not executed because Chrome remote debugging (`DevToolsActivePort`) was inactive.

### Verification Results
- **Frontend (`frontend/`):**
  - `npm test` (`vitest run`): **12 test files passed, 74 tests passed** in `13.29s`.
  - `npm run build` (`vite build`): **140 modules transformed** in `489ms` (`dist/index.html` `0.71 kB`, `dist/assets/index-2FZ1tcjZ.css` `247.46 kB`, `dist/assets/index-S0gORaGK.js` `612.58 kB`).

---

## UI Phase 3 – Cart, Checkout, Order Confirmation, Order History & Auth Redesign

### Changes Made
- **Shared Styles & Status Badges (`frontend/src/styles/global.css`, `frontend/src/components/common/OrderStatusBadge.jsx`, `frontend/src/components/admin/OrderStatusBadge.jsx`):**
  - Added `.nxc-sticky-summary`, `.nxc-checkout-steps`, `.nxc-select-card`, `.nxc-order-timeline`, `.nxc-auth-card`, `.nxc-unavailable-card`, responsive mobile breakpoints, and reduced-motion rules.
  - Promoted `OrderStatusBadge` to `components/common/` with uniform soft pill variants (`nxc-badge-*`) while re-exporting from `components/admin/OrderStatusBadge.jsx` without altering admin pages.
- **Cart & Checkout (`frontend/src/pages/CartPage.jsx`, `frontend/src/pages/CheckoutPage.jsx`):**
  - Upgraded `CartPage` with `thumb-md` square thumbnails, `.nxc-qty-stepper`, `.nxc-unavailable-card` left accent, sticky order summary (removing developer phase notes), inline clear-cart confirmation dialog, and skeleton loader.
  - Upgraded `CheckoutPage` with 3-step checkout stepper (`1. Cart`, `2. Delivery & Payment`, `3. Confirmation`), selectable `.nxc-select-card` address/COD panels (removing future gateway text), sticky Order Review with `thumb-sm` thumbnails, and preserved idempotency/address/validation behavior.
- **Order Confirmation & Order History (`frontend/src/pages/OrderConfirmationPage.jsx`, `frontend/src/pages/OrdersPage.jsx`, `frontend/src/pages/OrderDetailPage.jsx`):**
  - Redesigned `OrderConfirmationPage` with completed 3-step stepper, green confirmation icon + prominent `order_number`, shared `OrderStatusBadge`, `thumb-sm` ordered items, delivery address, and action CTAs.
  - Upgraded `OrdersPage` and `OrderDetailPage` with shared `OrderStatusBadge`, `thumb-md` square item thumbnails, 5-step fulfillment timeline (`Pending -> Confirmed -> Processing -> Shipped -> Delivered`), `CANCELLED` terminal banner, and inline cancel confirmation (`Confirm Cancellation` / `Keep Order`).
- **Authentication Pages (`frontend/src/pages/LoginPage.jsx`, `frontend/src/pages/RegisterPage.jsx`):**
  - Upgraded to centered `.nxc-auth-card` containers with brand mark, `.nxc-input` fields, `EyeIcon`/`EyeOffIcon` toggles, and live visual password requirements checklist on `RegisterPage`.
- **Tests (`frontend/src/test/cart.test.jsx`, `frontend/src/test/orders.test.jsx`):**
  - Updated `cart.test.jsx` to verify confirmation before `clearUserCart()`, and updated `orders.test.jsx` for `OrderStatusBadge` `Pending` labels on confirmation, cancel confirmation (`Keep Order` + `Confirm Cancellation`), 3-step indicator, and order progress timeline.

### Files Created
- **Frontend:** `frontend/src/components/common/OrderStatusBadge.jsx`

### Files Modified
- **Frontend:** `frontend/src/styles/global.css`, `frontend/src/components/admin/OrderStatusBadge.jsx`, `frontend/src/pages/CartPage.jsx`, `frontend/src/pages/CheckoutPage.jsx`, `frontend/src/pages/OrderConfirmationPage.jsx`, `frontend/src/pages/OrdersPage.jsx`, `frontend/src/pages/OrderDetailPage.jsx`, `frontend/src/pages/LoginPage.jsx`, `frontend/src/pages/RegisterPage.jsx`, `frontend/src/test/cart.test.jsx`, `frontend/src/test/orders.test.jsx`

### Scope Notes
- UI Phase 3 only: AssistantPage, Admin pages, backend code, and npm dependencies remain untouched. UI Phase 4 awaits approval.

### Verification Results
- **Frontend (`frontend/`):**
  - `npm test` (`vitest run`): **12 test files passed, 74 tests passed** in `15.01s`.
  - `npm run build` (`vite build`): **141 modules transformed** in `617ms` (`dist/index.html` `0.71 kB`, `dist/assets/index-q5gDOvdb.css` `250.66 kB`, `dist/assets/index-DFmpZZvW.js` `625.47 kB`).

---

## UI Phase 4 – AI Assistant Workspace Redesign

### Changes Made
- **Icons & Workspace Styles (`frontend/src/components/common/Icons.jsx`, `frontend/src/styles/global.css`):**
  - Added inline `SendIcon` SVG component and Phase 4 `.nxc-assistant-workspace`, `.nxc-conv-item`, `.nxc-chat-scroll`, `.nxc-chat-avatar*`, `.nxc-bubble-ai`/`.nxc-bubble-user`, `.nxc-source-card`/`.nxc-source-index`, `.nxc-suggestion-chip`, `.nxc-composer-box`, mobile width adjustments, and reduced-motion rules.
- **Conversation Sidebar (`frontend/src/components/assistant/ConversationSidebar.jsx`):**
  - Redesigned with responsive mobile `History` collapse toggle, count pill, `+ New Chat`, `.nxc-conv-item` active styling, `PackageIcon` product-context badges, skeleton loader, and confirmation-guarded deletion.
- **Chat Messages & Welcome Experience (`frontend/src/components/assistant/ChatMessageList.jsx`):**
  - Upgraded with `SparklesIcon`/`UserIcon` avatars, distinct user/assistant message bubbles with tabular timestamps, numbered `.nxc-source-card` citations, general and product-scoped `.nxc-suggestion-chip` welcome prompts (populate-only on click), explicit `has_context === false` informational notice without empty Sources, and history skeleton loader.
- **Assistant Page & Composer (`frontend/src/pages/AssistantPage.jsx`):**
  - Replaced raw `"AI RAG"` badge with `PageHeader` (`Documentation-Grounded AI`), upgraded product-context banner, added rounded `.nxc-composer-box` with live `2000`-character counter, keyboard shortcut hint, and `SendIcon` submit button while preserving error/retry/duplicate-submit protections.
- **Tests (`frontend/src/test/assistant.test.jsx`):**
  - Added integration test covering welcome suggestion chips without automatic API submission, `0 / 2000` to `54 / 2000` character counter, `maxLength`, and mobile `History` toggle (`11/11` passing in file).

### Files Modified
- **Frontend:** `frontend/src/components/common/Icons.jsx`, `frontend/src/styles/global.css`, `frontend/src/components/assistant/ConversationSidebar.jsx`, `frontend/src/components/assistant/ChatMessageList.jsx`, `frontend/src/pages/AssistantPage.jsx`, `frontend/src/test/assistant.test.jsx`

### Scope Notes
- UI Phase 4 only: Admin pages, Cart/Checkout/Orders/Auth pages, backend RAG/Gemini logic, API contracts, and npm dependencies remain untouched. UI Phase 5 awaits approval.

### Verification Results
- **Frontend (`frontend/`):**
  - `npm test` (`vitest run`): **12 test files passed, 75 tests passed** in `13.62s`.
  - `npm run build` (`vite build`): **141 modules transformed** in `500ms` (`dist/index.html` `0.71 kB`, `dist/assets/index-DL448H-h.css` `253.60 kB`, `dist/assets/index-CVqEA5YN.js` `630.74 kB`).

---

## UI Phase 5 – Admin Portal Redesign (Approved)

- **Shared Admin Shell & Navigation:**
  - Created `frontend/src/layouts/AdminLayout.jsx` (`AdminLayout`) providing a dark-slate sidebar (`.nxc-admin-shell`, `.nxc-admin-sidebar`), NexaCart Admin / Staff Workspace branding, mobile drawer toggle (`aria-label="Toggle admin menu"`, `#adminSidebarNavPanel`), and `"Return to Storefront"` link, wrapping all `/admin*` routes in `frontend/src/routes/AppRoutes.jsx` under `<ProtectedRoute requireAdmin>`.
  - Updated `frontend/src/components/admin/AdminSectionNav.jsx` to render vertical sidebar nav items with existing `Icons.jsx` SVG icons and `.nxc-admin-nav-link` styling while preserving `.active` `NavLink` semantics and `aria-label="Admin sections"`.
- **Admin Dashboard, Catalog, Orders & Documents:**
  - Updated `frontend/src/styles/global.css` with Phase 5 admin layout, `.nxc-kpi-card`, `.nxc-admin-stat-btn`, `.nxc-table`, `.nxc-modal-section`, and `< 992px` responsive drawer collapse rules.
  - Redesigned `AdminDashboardPage.jsx`, `AdminProductsPage.jsx`, `AdminCategoriesPage.jsx`, `AdminOrdersPage.jsx`, `AdminOrderDetailPage.jsx`, `AdminDocumentsPage.jsx`, `AdminOrderStats.jsx`, `DocumentStatusBadge.jsx`, `ProductFormModal.jsx`, `CategoryFormModal.jsx`, `DocumentUploadModal.jsx`, and `DocumentDetailModal.jsx` using `PageHeader`, `.nxc-filter-toolbar`, `.nxc-table`, soft `.nxc-badge-*` pills, fixed `ProductImage` `thumb-sm`/`thumb-md` thumbnails, `SkeletonBlock`/`SkeletonText` loaders, and `.nxc-mono` text previews while preserving all backend API contracts, status-transition rules, stock/form validation, and scrollable modal layout classes.
  - Cleaned up `AdminOrderDetailPage.jsx` status state reset into `loadOrder` and `submitStatusChange` (removing a redundant `useEffect([order])` that could overwrite in-progress status selection).
  - Added a responsive mobile sidebar toggle unit test in `frontend/src/test/adminCatalogDashboard.test.jsx`.

### Verification Results
- **Frontend (`frontend/`):**
  - `npm test` (`vitest run`): **12 test files passed, 76 tests passed** in `13.66s`.
  - `npm run build` (`vite build`): **141 modules transformed** in `474ms` (`dist/index.html` `0.71 kB`, `dist/assets/index-CrF43fcd.css` `255.97 kB`, `dist/assets/index-128ijKg8.js` `635.79 kB`).

---

## UI Phase 6 – Final Polish & Performance Optimization (Code & Tests Complete; Awaiting Approval)

### Performance Optimization
- **Bundle & Route Code Splitting (`frontend/src/main.jsx`, `frontend/src/routes/AppRoutes.jsx`, `frontend/src/layouts/MainLayout.jsx`, `frontend/src/layouts/AdminLayout.jsx`, `frontend/src/components/common/Skeletons.jsx`):**
  - Removed unused `import 'bootstrap/dist/js/bootstrap.bundle.min.js'` from `frontend/src/main.jsx` (all dropdowns, drawers, and modals are React-controlled with zero `data-bs-*` / `window.bootstrap` usage).
  - Removed unused `RoutePlaceholderPage` import and converted 17 secondary/admin/fallback route modules (`ProductsPage`, `ProductDetailPage`, `CartPage`, `CheckoutPage`, `OrderConfirmationPage`, `OrdersPage`, `OrderDetailPage`, `AssistantPage`, `ProfilePage`, `NotFoundPage`, `AdminLayout`, and all 6 `Admin*Page` views) to `React.lazy`, while keeping `HomePage`, `LoginPage`, and `RegisterPage` eager and keeping `ProtectedRoute` synchronous so auth guards redirect before loading protected chunks.
  - Added `RouteFallback` skeleton inside `Skeletons.jsx` and placed `<Suspense fallback={<RouteFallback />}>` around `<Outlet />` in both `MainLayout.jsx` and `AdminLayout.jsx` so navigation keeps shell chrome mounted while showing design-system skeletons.
  - Reduced initial production entry JS chunk from **`635.79 kB` (`174.92 kB` gzip)** to **`380.76 kB` (`119.14 kB` gzip)** (**-40.1% / -255.03 kB raw**), eliminating Vite's `> 500 kB` chunk size warning.

### Accessibility, Visual Consistency & Responsive Polish
- **Modal Keyboard & Focus Management (`frontend/src/hooks/useModalAccessibility.js`):** Added reusable dialog hook providing initial dialog focus placement, `Escape`-to-close (blocked safely while `isSubmitting`/`isIndexing`), `Tab`/`Shift+Tab` focus trapping, and focus restoration to the triggering button across `ProductFormModal.jsx`, `CategoryFormModal.jsx`, `DocumentUploadModal.jsx`, and `DocumentDetailModal.jsx`.
- **Skip Link, Reduced Motion & Responsive Details (`frontend/src/layouts/MainLayout.jsx`, `frontend/src/pages/AssistantPage.jsx`, `frontend/src/styles/global.css`):** Added keyboard `.nxc-skip-link` (`Skip to main content` -> `#main-content`), consolidated duplicate `@media (prefers-reduced-motion: reduce)` rules across all UI Phase 1–5 interactive classes + `scroll-behavior: auto`, honored `prefers-reduced-motion` in `AssistantPage.jsx` `scrollIntoView`, clamped `.nxc-media-detail` (`clamp(240px, 58vw, 360px)`), and added `.nxc-spec-row > *` word-wrapping (`min-width: 0; overflow-wrap: anywhere`) for narrow viewports.
- **Visual Consistency (`frontend/src/pages/ProfilePage.jsx`, `frontend/src/pages/NotFoundPage.jsx`):** Upgraded `ProfilePage.jsx` and `NotFoundPage.jsx` from legacy `nexacart-card` / raw Bootstrap buttons to `.nxc-card`, `PageHeader`, `.nxc-btn`, `.nxc-badge-primary`, `PackageIcon` empty states, and `SkeletonText` loaders.
- **Tests (`frontend/src/test/designSystem.test.jsx`):** Added 3 regression tests for `RouteFallback`, modal `Escape`/focus-restoration behavior, and `MainLayout` skip link.

### Files Created
- **Frontend:** `frontend/src/hooks/useModalAccessibility.js`

### Files Modified
- **Frontend:** `frontend/src/main.jsx`, `frontend/src/routes/AppRoutes.jsx`, `frontend/src/layouts/MainLayout.jsx`, `frontend/src/layouts/AdminLayout.jsx`, `frontend/src/components/common/Skeletons.jsx`, `frontend/src/components/admin/ProductFormModal.jsx`, `frontend/src/components/admin/CategoryFormModal.jsx`, `frontend/src/components/admin/DocumentUploadModal.jsx`, `frontend/src/components/admin/DocumentDetailModal.jsx`, `frontend/src/pages/AssistantPage.jsx`, `frontend/src/pages/ProfilePage.jsx`, `frontend/src/pages/NotFoundPage.jsx`, `frontend/src/styles/global.css`, `frontend/src/test/designSystem.test.jsx`

### Verification Results
- **Frontend (`frontend/`):**
  - `npm test` (`vitest run`): **12 test files passed, 79 tests passed** in `13.71s`.
  - `npm run build` (`vite build`): **141 modules transformed** in `511ms`, initial entry JS `380.76 kB` (`119.14 kB` gzip) + `256.49 kB` CSS (`35.68 kB` gzip) + split route chunks (`AdminDocumentsPage` `25.29 kB`, `AdminProductsPage` `21.04 kB`, `AssistantPage` `19.65 kB`, `CheckoutPage` `14.83 kB`, etc.).
- **Backend (`backend/`):**
  - `.\venv\Scripts\python.exe manage.py check`: **Passed** (`0` issues).
  - `.\venv\Scripts\python.exe manage.py test --noinput` (against MySQL): **146/146 tests passed** in `117.281s` (`OK`).
- **Remaining Issues:** Automated headless Chrome browser inspection unavailable (`DevToolsActivePort` inactive); live Gemini verification and manual multi-viewport walkthrough (`1440px`, `1024px`, `768px`, `375px`) remain open per `CURRENT_TASK.md`.

---

## AI Assistant Enhancement – Replace Document Citations with Product Cards (Code & Tests Complete; Awaiting Approval)

- **Customer-Facing Product Cards (`frontend/src/components/assistant/AssistantProductCard.jsx`, `frontend/src/styles/global.css`):**
  - Created `AssistantProductCard` reusing `ProductImage` (`size="thumb-md"` with broken/missing fallback), `formatPrice`, `getDiscountPercentage`, `.nxc-badge-success`/`.nxc-badge-danger` stock indicators (`In Stock` / `Out of Stock`), brand & category metadata, 2-line clamped product name, current INR price (plus strikethrough MRP if discounted), and a `.stretched-link` `"View Product"` `<Link to="/products/<id>">` button inside `.nxc-assistant-products-grid` with reduced-motion hover support.
- **Product Resolution, Caching & Source Preservation (`frontend/src/components/assistant/ChatMessageList.jsx`, `frontend/src/pages/AssistantPage.jsx`):**
  - Replaced the visible `Sources` section in `ChatMessageList.jsx` with deduplicated `AssistantProductCard` cards driven by `getMessageProductIds(message, conversationProductId)`, while leaving backend `sources` data untouched internally on every `Message` object (`response.sources`).
  - Added `productsById` caching and `requestedProductIdsRef` deduplication in `AssistantPage.jsx` so `?product=<id>` product-scoped conversations reuse loaded `urlProduct` with zero redundant `getProductById()` calls, sidebar product conversations resolve their linked product once, and general conversations display cards only for deduplicated valid `product_id`s in grounded `msg.sources` (`has_context !== false`) with no unrelated or mock products.
- **Tests (`frontend/src/test/assistant.test.jsx`):**
  - Updated existing assistant tests and added multi-product integration coverage verifying product-specific cache reuse, hidden customer document source labels (`Page 2`, `Page 3`, PDF/TXT titles), empty card suppression when no relevant product exists, multi-product deduplication (`Related Products`), exclusion of unrelated catalog products, stock badges, image/broken-image fallbacks, and `"View Product"` navigation to `/products/:id`.

### Verification Results
- **Frontend (`frontend/`):**
  - `npm test` (`vitest run`): **12 test files passed, 80 tests passed** in `12.97s` (`assistant.test.jsx`: `12/12` passed).
  - `npm run build` (`vite build`): **142 modules transformed** in `916ms` (`AssistantPage` chunk `21.74 kB` / `6.50 kB` gzip; initial entry JS `380.76 kB` / `119.14 kB` gzip).
