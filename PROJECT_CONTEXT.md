# NexaCart – Project Context & Technical Reference

## 1. Project Overview

**NexaCart** is an e-commerce platform featuring an AI-powered Product Knowledge Assistant. Customers can browse products and ask natural-language questions about product specifications, features, compatibility, warranties, and usage instructions. Answers are generated using a custom Retrieval-Augmented Generation (RAG) pipeline grounded strictly in administrator-uploaded product documentation (PDF and TXT files). When documentation does not contain the requested information, the assistant informs the customer instead of fabricating answers.

---

## 2. Technology Stack

Verified against `backend/requirements.txt`, `backend/config/settings.py`, and the backend virtual environment (`backend/venv`):

| Layer | Technology / Package | Verified Version / Configuration |
|---|---|---|
| Language Runtime | Python | `3.14.2` |
| Backend Framework | Django + Django REST Framework | `Django==6.0.11`, `djangorestframework==3.18.3` |
| Authentication | SimpleJWT | `djangorestframework_simplejwt==5.5.1` (Bearer JWT; 60m access, 7d rotating refresh) |
| CORS | django-cors-headers | `django-cors-headers==4.9.0` (allows `http://localhost:5173`) |
| Main Database | MySQL | Configured via `django.db.backends.mysql` (`mysqlclient==2.3.2`, MySQL `8.0.42` per project specification) |
| Vector Database | ChromaDB | `chromadb==1.5.9` (`PersistentClient` at `backend/vector_store/`, collection `nexacart_product_knowledge`, cosine space) |
| Embeddings | Sentence Transformers | `sentence-transformers==6.3.0`, local model `sentence-transformers/all-MiniLM-L6-v2` |
| Document Parsing | pypdf & Pillow | `pypdf==7.3.1`, `pillow==13.0.0` |
| LLM | Google Gemini API (`google-genai`) | `google-genai==3.9.0` (Interactions API via `GEMINI_API_KEY` and `GEMINI_MODEL` in `backend/.env`) |
| RAG Pipeline | Custom Python Implementation | `backend/services/rag_service.py` |
| Frontend Runtime & Build | Node.js / npm / Vite | Node `v24.19.0`, npm `11.17.0`, `vite@^8.4.2`, `@vitejs/plugin-react@^6.3.1` |
| Frontend Framework & UI | React + Bootstrap 5 | `react@^19.3.1`, `react-dom@^19.3.1`, `bootstrap@^5.3.9` |
| Frontend Routing & HTTP | React Router DOM + Axios | `react-router-dom@^7.18.7`, `axios@^1.22.0` |

---

## 3. Repository & Architecture

### 3.1 Actual Directory Structure

```text
Nexacart/
├── backend/
│   ├── accounts/          # JWT authentication & user profile management
│   ├── cart/              # Database-backed Cart & CartItem models, REST APIs, tests
│   │   └── migrations/0001_initial.py
│   ├── chatbot/           # Conversation/Message models, Chat & Conversation REST APIs, tests
│   │   ├── management/commands/test_gemini.py
│   │   └── migrations/0001_initial.py
│   ├── config/            # Django settings, root URL routing, WSGI/ASGI
│   ├── documents/         # Document model, admin upload/indexing/search APIs, tests
│   ├── orders/            # Address, Order & OrderItem models, atomic checkout & order APIs, tests
│   │   └── migrations/0001_initial.py
│   ├── products/          # Category & Product models, catalog REST APIs, tests
│   ├── services/          # Modular AI, RAG, embedding, vector-store, and extraction services
│   │   ├── document_service.py
│   │   ├── chunking_service.py
│   │   ├── embedding_service.py
│   │   ├── chroma_service.py
│   │   ├── indexing_service.py
│   │   ├── gemini_service.py
│   │   └── rag_service.py
│   ├── media/             # Public media root (product/category images; git-ignored)
│   ├── private_media/     # Private storage root for uploaded knowledge docs (git-ignored)
│   ├── vector_store/      # Local ChromaDB persistence directory (git-ignored)
│   ├── venv/              # Python 3.14.2 virtual environment (git-ignored)
│   ├── .env               # Environment secrets and DB/Gemini config (git-ignored)
│   ├── .gitignore
│   ├── manage.py
│   └── requirements.txt
└── frontend/
    ├── public/
    ├── src/
    │   ├── assets/
    │   ├── components/
    │   │   ├── admin/
    │   │   │   ├── AdminOrderStats.jsx     # Staff order summary cards (button filter pills + tabular numerals)
    │   │   │   ├── AdminSectionNav.jsx     # Vertical dark-slate sidebar nav (Dashboard/Products/Categories/Orders/Documents)
    │   │   │   ├── CategoryFormModal.jsx   # Scrollable modal form with image preview
    │   │   │   ├── DocumentDetailModal.jsx # Admin document details, error & extracted text preview
    │   │   │   ├── DocumentStatusBadge.jsx # Extraction & vector indexing status badges
    │   │   │   ├── DocumentUploadModal.jsx # Validated PDF/TXT upload modal form
    │   │   │   ├── OrderStatusBadge.jsx    # Fulfillment & payment status badges
    │   │   │   └── ProductFormModal.jsx    # Scrollable modal form with specs & image preview
    │   │   ├── assistant/
    │   │   │   ├── AssistantProductCard.jsx # Compact assistant response product recommendation card
    │   │   │   ├── ChatMessageList.jsx      # Chat bubbles, timestamps & related product cards (sources retained internally)
    │   │   │   └── ConversationSidebar.jsx  # New Chat, history list & delete confirmation
    │   │   ├── common/
    │   │   │   ├── Icons.jsx            # Reusable inline SVG icon primitives (zero dependencies)
    │   │   │   ├── OrderStatusBadge.jsx # Shared fulfillment & payment soft status pills
    │   │   │   ├── PageHeader.jsx       # Shared header with optional eyebrow, breadcrumbs & actions
    │   │   │   ├── ProductImage.jsx     # Responsive product/category image presets & fallback
    │   │   │   └── Skeletons.jsx        # Accessible shimmer skeletons + RouteFallback loader
    │   │   ├── layout/
    │   │   │   ├── Navbar.jsx
    │   │   │   └── Footer.jsx
    │   │   └── storefront/
    │   │       └── ProductCard.jsx  # Catalog card with pricing, stock & Add-to-Cart action
    │   ├── context/
    │   │   ├── AuthContext.jsx    # Central JWT auth state, login/register/logout, session restore
    │   │   └── CartContext.jsx    # Authenticated DB-backed cart state, totals & mutations
    │   ├── hooks/
    │   │   ├── useAuth.js             # Hook wrapper for AuthContext
    │   │   ├── useCart.js             # Hook wrapper for CartContext
    │   │   └── useModalAccessibility.js # Escape-close, focus placement, Tab trap & restore
    │   ├── layouts/
    │   │   ├── AdminLayout.jsx
    │   │   └── MainLayout.jsx
    │   ├── pages/
    │   │   ├── HomePage.jsx              # Storefront hero, categories, latest arrivals, AI CTA
    │   │   ├── ProductsPage.jsx          # Search, category/price filter, sort & catalog grid
    │   │   ├── ProductDetailPage.jsx     # Full specs, warranty, quantity & Add-to-Cart
    │   │   ├── CartPage.jsx              # Authenticated cart items, qty controls & summary
    │   │   ├── CheckoutPage.jsx          # Address selection/entry, order review & COD checkout
    │   │   ├── OrderConfirmationPage.jsx # Post-checkout confirmation receipt
    │   │   ├── OrdersPage.jsx            # Customer order history list
    │   │   ├── OrderDetailPage.jsx       # Historical order receipt & cancellation
    │   │   ├── AssistantPage.jsx         # Authenticated RAG AI Assistant workspace
    │   │   ├── admin/
    │   │   │   ├── AdminCategoriesPage.jsx  # Staff category CRUD & safe delete
    │   │   │   ├── AdminDashboardPage.jsx   # Storefront metrics, revenue & low-stock
    │   │   │   ├── AdminDocumentsPage.jsx   # Staff document upload, extraction & ChromaDB indexing
    │   │   │   ├── AdminOrdersPage.jsx      # Admin order summary, filters & table
    │   │   │   ├── AdminOrderDetailPage.jsx # Admin order detail & status transitions
    │   │   │   └── AdminProductsPage.jsx    # Staff product CRUD, filters & sorting
    │   │   ├── ProfilePage.jsx           # Account info & saved delivery address CRUD
    │   │   ├── LoginPage.jsx             # Username/password login UI with redirect-back support
    │   │   ├── RegisterPage.jsx          # Customer registration UI matching RegisterSerializer
    │   │   ├── RoutePlaceholderPage.jsx
    │   │   └── NotFoundPage.jsx
    │   ├── routes/
    │   │   ├── AppRoutes.jsx
    │   │   └── ProtectedRoute.jsx # Customer & admin route guard with loading/redirect
    │   ├── services/
    │   │   ├── api.js             # Axios instance, Bearer interceptor, queued 401 refresh
    │   │   ├── authService.js     # Register, login, and profile API calls
    │   │   ├── addressService.js  # Customer saved delivery address CRUD API calls
    │   │   ├── cartService.js     # Authenticated cart CRUD & clear API calls
    │   │   ├── categoryService.js # Category listing, admin CRUD & refresh event
    │   │   ├── chatbotService.js  # AI chat (60s timeout) & conversation API calls
    │   │   ├── documentService.js # Admin document list, upload, index/reindex & delete calls
    │   │   ├── orderService.js    # Checkout, orders, admin dashboard & status API calls
    │   │   ├── productService.js  # Catalog search/filter/sort & product detail API calls
    │   │   └── endpoints.js
    │   ├── styles/
    │   │   └── global.css         # NexaCart Slate+Indigo+Sky tokens, typography, cards, skeletons
    │   ├── test/
    │   │   ├── setup.js
    │   │   ├── api.test.js        # Axios interceptor & refresh queue unit tests
    │   │   ├── auth.test.jsx      # AuthContext, ProtectedRoute, Login/Register & Navbar tests
    │   │   ├── cart.test.jsx      # CartContext, CartPage, ProductCard/Detail & auth cart tests
    │   │   ├── adminCatalogDashboard.test.jsx # Admin dashboard, products & categories tests
    │   │   ├── adminDocuments.test.jsx # Admin document upload, indexing, detail & delete tests
    │   │   ├── adminOrders.test.jsx # Admin dashboard, filters, details & status transition tests
    │   │   ├── assistant.test.jsx   # AI Assistant chat, history, sources & errors tests
    │   │   ├── chatbotService.test.js # Chatbot service payload & timeout tests
    │   │   ├── designSystem.test.jsx  # UI Phase 1 ProductImage, PageHeader, Icons & Skeletons tests
    │   │   ├── formatters.test.js   # resolveMediaUrl & category event tests
    │   │   ├── orders.test.jsx    # Addresses, Checkout, Confirmation, Orders & Cancel tests
    │   │   └── storefront.test.jsx # Homepage, Catalog filters/search/sort, Detail & mobile nav tests
    │   ├── utils/
    │   │   ├── formatters.js      # INR currency formatting, discount calc, media URL resolution
    │   │   └── tokenStorage.js    # localStorage access/refresh token & user persistence helpers
    │   ├── App.jsx                # Wraps AppRoutes with AuthProvider and CartProvider
    │   └── main.jsx
    ├── .env                       # Local Vite dev env vars (git-ignored)
    ├── .env.example
    ├── .gitignore
    ├── index.html
    ├── package.json
    ├── package-lock.json
    └── vite.config.js
```

### 3.2 Backend Application Architecture

1. **Accounts (`backend/accounts/`)**:
   - Uses Django's built-in `User` model (`is_staff` / `is_superuser` for admin privileges).
   - Endpoints under `/api/accounts/`: `register/`, `login/`, `token/refresh/`, `token/verify/`, `profile/`, and admin-only `users/`.
2. **Products (`backend/products/`)**:
   - Models: `Category` (unique name/slug, `is_active`) and `Product` (ForeignKey to `Category`, `brand`, `DecimalField` `price` & `original_price`, `image`, JSON `specifications`, `warranty`, `compatibility`, `usage_instructions`, `stock_quantity`, `is_active`).
   - Endpoints under `/api/`: `categories/` and `products/` (public read for active items/categories, search by name/brand, filter by category/brand/min_price/max_price, sort by price/created_at; staff/superuser write access).
3. **Documents (`backend/documents/`)**:
   - Model: `Document` linked to `products.Product`, stored in Django's `private_documents` storage (`backend/private_media/`) using UUID-prefixed, product-scoped safe paths (`document_upload_path`), supporting PDF and TXT up to 10 MB with magic-byte validation.
   - Tracks extraction independently from vector indexing:
     - Extraction: `status` (`PENDING`, `PROCESSING`, `COMPLETED`, `FAILED`), `extracted_text`, `page_count`, `error_message`.
     - Vector indexing: `indexing_status` (`PENDING`, `PROCESSING`, `INDEXED`, `FAILED`), `indexed_at`, `indexing_error`.
   - Staff/superuser-only endpoints under `/api/`: `documents/`, `documents/<id>/index/`, `documents/<id>/reindex/`, `documents/<id>/index-status/`, `products/<product_id>/documents/`, and `knowledge/search/`.
4. **Shopping Cart (`backend/cart/`)**:
   - Models (`cart/migrations/0001_initial.py`): `Cart` (`OneToOneField` to `AUTH_USER_MODEL`, timestamps) and `CartItem` (`ForeignKey` to `Cart` & `products.Product`, `PositiveIntegerField` `quantity >= 1`, `UniqueConstraint(['cart', 'product'], name='unique_cart_product')`).
   - Endpoints under `/api/cart/` (all require `IsAuthenticated`, strictly scoped to `request.user`):
     - `GET /api/cart/`: Auto-creates/retrieves user cart with `id`, `items`, `total_items`, `subtotal`, `total`, `updated_at`.
     - `POST /api/cart/items/`: Adds item or increments quantity under `transaction.atomic()` + `select_for_update()`.
     - `PATCH /api/cart/items/<item_id>/`: Sets exact quantity (`>= 1`) under stock & active status locks.
     - `DELETE /api/cart/items/<item_id>/`: Removes single item owned by `request.user`.
     - `DELETE /api/cart/clear/`: Clears all items in the user's cart.
   - Business rules: Server-computed `Decimal` `unit_price`, `line_total`, `subtotal`, and `total` (`total == subtotal`; client-supplied prices ignored); rejects inactive products, inactive categories, out-of-stock products, and quantities exceeding `stock_quantity`; preserves existing cart items that later become unavailable (`is_available: false`, `availability_message` populated, still counted in `total_items`, excluded from payable `subtotal`/`total`).
5. **Checkout, Addresses & Orders (`backend/orders/`)**:
   - Models (`orders/migrations/0001_initial.py`):
     - `Address`: `ForeignKey` to `AUTH_USER_MODEL`, `full_name`, `phone_number`, `address_line_1`, `address_line_2`, `city`, `state`, `postal_code`, `country`, `is_default`, timestamps; transaction-safe user-row locking auto-defaults the first address, enforces one default per user, and promotes a replacement default on delete.
     - `Order`: unique `order_number` (`NXC-YYYYMMDD-XXXXXX`), `user` (`ForeignKey` with `on_delete=PROTECT` to prevent accidental erasure of historical orders), `(user, idempotency_key)` unique constraint, decoupled `status` (`PENDING`, `CONFIRMED`, `PROCESSING`, `SHIPPED`, `DELIVERED`, `CANCELLED`) and `payment_status` (`PENDING`, `PAID`, `FAILED`, `REFUNDED`), `payment_method` (`COD`), `Decimal` monetary fields (`subtotal`, `shipping_cost`, `tax_amount`, `discount_amount`, `total_amount`), immutable `shipping_address` JSON snapshot, `source_address` (`SET_NULL`), `stock_deducted` boolean, `notes`.
     - `OrderItem`: `order` (CASCADE), `product` (`SET_NULL`, nullable), `product_name`, `product_brand`, `product_image`, `unit_price`, `quantity`, `line_total` snapshots preserved independently of future product edits/deletions.
   - Endpoints under `/api/` (`IsAuthenticated`, admin routes additionally `IsStaffOrSuperUser`):
     - `GET/POST/PATCH/DELETE /api/addresses/` & `/api/addresses/<id>/`
     - `GET/POST /api/orders/` (atomic cart checkout supporting `address_id` or inline `shipping_address` + `save_address`, deterministic `Product.objects.select_for_update().order_by('id')` stock locking, `idempotency_key` replay protection, server `Decimal` math, cart clear after commit)
     - `GET /api/orders/<id>/` and `POST /api/orders/<id>/cancel/` (customer cancels own `PENDING`/`CONFIRMED` order; restores stock once and sets `stock_deducted=False`)
     - `GET /api/orders/admin/` (with `?status=` and `?search=` filtering by `order_number` / `user__username`, returning `customer_email`), `GET /api/orders/admin/dashboard/` (admin dashboard metrics, strictly paid non-cancelled `total_revenue`, customer-available active/low-stock products, `recent_orders`, `sales_overview`), `GET /api/orders/admin/summary/` (Django ORM status counts across all orders), `GET /api/orders/admin/<id>/` (exposing `customer_email` & `allowed_transitions` from `ALLOWED_ADMIN_STATUS_TRANSITIONS`), and `PATCH /api/orders/admin/<id>/status/` (validated transition graph, idempotent stock restoration on `CANCELLED`). Customer-facing `/api/orders/*` endpoints never expose `customer_email` or `allowed_transitions`.
6. **Frontend (`frontend/`)**:
   - **Technology Stack**: React `^19.3.1` with Vite `^8.4.2` (`@vitejs/plugin-react`), Bootstrap `^5.3.9` CSS (`bootstrap.min.css` imported in `src/main.jsx` alongside `src/styles/global.css`; unused `bootstrap.bundle.min.js` removed in UI Phase 6), React Router DOM `^7.18.7`, and Axios `^1.22.0` (tested via `vitest@^5.1.2`, `@testing-library/react@^16.3.3`, `jsdom`). Vite dev server runs on port `5173` (`frontend/vite.config.js`), matching backend `CORS_ALLOWED_ORIGINS = ['http://localhost:5173']`.
   - **Authentication Architecture (`src/context/AuthContext.jsx`, `src/hooks/useAuth.js`, `src/services/authService.js`)**:
     - Integrates directly with Django `accounts` endpoints: `POST /api/accounts/register/` (returns HTTP `201` `{ message, user }`, redirects to `/login`), `POST /api/accounts/login/` (accepts `{ username, password }`, returns `{ access, refresh, user }`), `POST /api/accounts/token/refresh/` (SimpleJWT with `ROTATE_REFRESH_TOKENS = True`, returns `{ access, refresh }`), and `GET /api/accounts/profile/` (`IsAuthenticated`).
     - No backend logout/token-blacklisting endpoint exists; `logout()` clears client tokens and state without calling an invented endpoint.
     - Admin privilege matches backend `IsStaffOrSuperUser`: `Boolean(user && (user.is_staff || user.is_superuser))`.
     - `AuthContext` manages `user`, `isAuthenticated`, `isAdmin`, `isInitializing`, `isSubmitting`, `isLoading`, and `authError`; exposes `login()`, `register()`, `logout()`, `refreshProfile()`, and `clearAuthError()`.
     - On initial mount/page refresh, when stored tokens exist, `AuthProvider` calls `GET /api/accounts/profile/` to restore/verify the live session (leveraging automatic 401 refresh if the access token expired while refresh token remains valid).
   - **Token Storage (`src/utils/tokenStorage.js`)**:
     - Persists `nexacart_access_token`, `nexacart_refresh_token`, and non-sensitive `nexacart_user` metadata (`id`, `username`, `email`, `first_name`, `last_name`, `is_staff`, `is_superuser`, `date_joined`) in `localStorage` via safe wrappers (`getTokens`, `setTokens`, `getStoredUser`, `setStoredUser`, `clearAuthStorage`); passwords are never stored.
     - *Security trade-off:* Storing JWTs in `localStorage` enables simple SPA persistence across refreshes under Vite dev/API separation, but exposes tokens to potential XSS scripts compared to `HttpOnly` SameSite cookies; XSS hygiene and backend permissions remain critical, and migrating to `HttpOnly` refresh cookies is recommended before production hardening.
   - **Axios Configuration & Refresh Handling (`src/services/api.js`, `src/services/endpoints.js`)**:
     - `api` reads `import.meta.env.VITE_API_BASE_URL` (defaulting to `http://127.0.0.1:8000/api`, trailing slashes stripped), sets JSON headers, and sets a 15s timeout.
     - Request interceptor attaches `Authorization: Bearer <access>` from `tokenStorage` when present and removes stale headers when absent.
     - Response interceptor handles HTTP `401` by performing a single-flight refresh via bare `axios.post()` to `/accounts/token/refresh/`, storing the new `access` (and rotated `refresh`) token, queueing concurrent expired-token requests (`failedQueue`) to retry once with the refreshed token, skipping refresh on auth endpoints (`_retry` + `SKIP_REFRESH_PATHS`) to prevent infinite loops, and invoking `registerAuthFailureHandler` (clearing storage, resetting user state, and redirecting to `/login`) if refresh fails.
     - `ENDPOINTS` in `src/services/endpoints.js` maps `/accounts/*`, `/categories/*`, `/products/*`, `/documents/*`, `/knowledge/search/`, and `/chatbot/*` paths matching Django URLs.
   - **Routing Architecture & Protection (`src/routes/AppRoutes.jsx`, `src/routes/ProtectedRoute.jsx`, `src/layouts/MainLayout.jsx`, `src/layouts/AdminLayout.jsx`)**:
     - `BrowserRouter` in `src/main.jsx` wraps `<App />`, which mounts `<AuthProvider>` around `<AppRoutes />`.
     - `HomePage`, `LoginPage`, and `RegisterPage` load eagerly for instant entry/auth rendering, while secondary storefront, customer account, AI assistant, fallback, and admin routes (`ProductsPage`, `ProductDetailPage`, `CartPage`, `CheckoutPage`, `OrdersPage`, `OrderConfirmationPage`, `OrderDetailPage`, `AssistantPage`, `ProfilePage`, `NotFoundPage`, `AdminLayout`, and all `Admin*Page` views) use `React.lazy` with `<Suspense fallback={<RouteFallback />}>` inside `MainLayout` (`#main-content` skip link) and `AdminLayout`.
     - Public storefront routes: `/` (`HomePage`), `/products` (`ProductsPage` supporting `?search=`, `?category=`, `?min_price=`, `?max_price=`, `?ordering=`), `/products/:id` (`ProductDetailPage`).
     - Authentication routes: `/login` (`LoginPage` with `from` redirect-back support), `/register` (`RegisterPage` matching all 6 `RegisterSerializer` fields).
     - Protected customer routes (`ProtectedRoute`): `/cart` (`CartPage`), `/checkout` (`CheckoutPage`), `/orders` (`OrdersPage`), `/orders/:id/confirmation` (`OrderConfirmationPage`), `/orders/:id` (`OrderDetailPage`), `/profile` (`ProfilePage`), `/assistant` (`AssistantPage` with optional `?product=<id>` context). Displays loading spinner while `isInitializing`, redirects unauthenticated users to `/login` with `state={{ from: location }}`.
     - Protected admin routes (`ProtectedRoute requireAdmin`): `/admin` (`AdminDashboardPage`), `/admin/products` (`AdminProductsPage`), `/admin/categories` (`AdminCategoriesPage`), `/admin/orders` (`AdminOrdersPage`), `/admin/orders/:id` (`AdminOrderDetailPage`), and `/admin/documents` (`AdminDocumentsPage`), redirecting authenticated non-admin users to `/`. Frontend guards only guide navigation; Django `IsAuthenticated` and `IsStaffOrSuperUser` permissions remain authoritative.
     - `Navbar.jsx` uses the dark-slate `.nxc-navbar` design with geometric inline SVG logo mark, `Home`, `Shop`, live `Categories` dropdown, `AI Assistant`, integrated desktop quick-search bar (`/products?search=...`), live Cart pill (`/cart` with `totalItems`), Login/Register vs. Account dropdown (`My Orders`, `Profile`, `Admin Portal` for staff, `Logout`), dedicated `Admin` link restricted to `isAdmin` (kept active across `/admin*`), and accessible mobile toggle.
     - `Footer.jsx` displays the dark-slate multi-column commercial footer with brand mark, Shop navigation, Customer Account links, AI Assistant CTA, factual trust notes (`Verified Product Documentation`, `Cash on Delivery (COD) Available`), and copyright notice.
   - **Storefront & Cart Architecture (`src/context/CartContext.jsx`, `src/hooks/useCart.js`, `src/services/`, `src/pages/`, `src/components/`, `src/utils/formatters.js`)**:
     - **Services (`categoryService.js`, `productService.js`, `cartService.js`)**: Reuses Axios `api` to fetch `GET /api/categories/`, `GET /api/products/`, `GET /api/products/<id>/`, and authenticated `/api/cart/*` endpoints. Django returns flat arrays without server-side pagination, and backend filters handle search/category/price/sorting directly (`ordering` = `-created_at`, `price`, `-price`).
     - **Cart State (`CartContext.jsx`, `useCart.js`)**: Mounted inside `AuthProvider` in `App.jsx`; loads cart after login/session restore, deduplicates concurrent fetches, resets cleanly on logout and user switches, and exposes `items`, `totalItems`, `subtotal`, `total`, `isLoading`, `error`, `addItem`, `updateQuantity`, `removeItem`, `clearCart`, and `refreshCart`. Unauthenticated `"Add to Cart"` clicks redirect to `/login` with destination preservation.
     - **Homepage (`HomePage.jsx`)**: Renders the slate-indigo hero section (`"Discover Products You'll Love"` with Shop Now, AI Shopping Assistant, trust cues, and feature panel), backend categories grid (`CategoryGridSkeleton` loading state + 2-line clamped cards linking to `/products?category=<id>`), latest arrivals (`ProductGridSkeleton` loading state + `FEATURED_PRODUCT_LIMIT = 4` `ProductCard` grid from `GET /api/products/?ordering=-created_at`), and `.nxc-ai-promo` AI Assistant promotional section.
     - **Product Listing (`ProductsPage.jsx`) & `ProductCard.jsx`**: Uses `.nxc-product-card` with uniform 4:3 `ProductImage` (`size="card"`, `object-fit: contain`), overlay discount/stock badges, 2-line title clamp, selling price + MRP + INR savings, subtle `View Details` link, and one prominent `Add to Cart` CTA; `ProductsPage` adds `PageHeader` with `eyebrow`/`actions`, cohesive `.nxc-filter-toolbar` with mobile `Filter & Sort` collapse toggle, removable `.nxc-filter-chip` active filter tags, URL-synced search/category/price/sort controls, `ProductGridSkeleton` loading state, error retry, and empty state.
     - **Product Detail (`ProductDetailPage.jsx`)**: Validates numeric product ID, renders breadcrumb navigation, `.nxc-detail-gallery` (`ProductImage size="detail"`), brand/category/stock metadata, dedicated `.nxc-buy-box` (selling price + MRP + discount % + savings callout, touch-friendly `.nxc-qty-stepper`, `Add to Cart` with feedback, distinctive `Ask NexaCart AI` button linking to `/assistant?product=<id>`), `SkeletonBlock`/`SkeletonText` loading placeholder, `.nxc-spec-list` `<dl>` key-value technical specifications rows, and structured Warranty, Compatibility & Usage cards.
     - **AI Assistant (`AssistantPage.jsx`, `ConversationSidebar.jsx`, `ChatMessageList.jsx`, `AssistantProductCard.jsx`, `chatbotService.js`)**: Protected `.nxc-assistant-workspace` RAG chat workspace featuring responsive `ConversationSidebar` (mobile History collapse toggle, count pill, `+ New Chat`, active highlights, `PackageIcon` product labels, skeleton loader, confirmation-guarded delete), `ChatMessageList` (`.nxc-chat-avatar` with `SparklesIcon`/`UserIcon`, distinct `.nxc-bubble-ai`/`.nxc-bubble-user` bubbles with tabular timestamps, deduplicated compact `.nxc-assistant-products-grid` `AssistantProductCard` recommendations resolved from product-scoped conversation context or retrieved `sources[].product_id` metadata while keeping `msg.sources` internal, general & product-scoped `.nxc-suggestion-chip` welcome prompts that populate without auto-sending, explicit `has_context === false` informational notice), `AssistantPage` cached `productsById` reuse (reusing `urlProduct` with zero redundant requests), and rounded `.nxc-composer-box` (`2000`-character counter, Enter/Shift+Enter, `SendIcon`, duplicate-submit prevention, input restoration on failure, `400`/`404`/`429`/`503`/`504`/timeout retry handling).
     - **Cart Page (`CartPage.jsx`)**: Renders square `thumb-md` (`88x88`) thumbnails, brand/category metadata, `.nxc-qty-stepper` controls bounded by stock, line total, `Remove` button, inline confirmation before `Clear Cart`, `.nxc-unavailable-card` left-accent warning treatment for stale items, `.nxc-sticky-summary` desktop summary (`totalItems`, `subtotal`, `total`, COD note), skeleton loading, empty state, and `Proceed to Checkout`.
     - **Profile & Addresses (`ProfilePage.jsx`, `addressService.js`)**: Displays account info and full saved delivery address CRUD (list, add, edit, delete, set default) using `PageHeader`, `.nxc-card`, `.nxc-btn`, `.nxc-badge-primary`, and `SkeletonText` loading feedback.
     - **Checkout, Customer Orders & Admin Workspace (`CheckoutPage.jsx`, `OrderConfirmationPage.jsx`, `OrdersPage.jsx`, `OrderDetailPage.jsx`, `layouts/AdminLayout.jsx`, `admin/AdminDashboardPage.jsx`, `admin/AdminProductsPage.jsx`, `admin/AdminCategoriesPage.jsx`, `admin/AdminOrdersPage.jsx`, `admin/AdminOrderDetailPage.jsx`, `admin/AdminDocumentsPage.jsx`, `orderService.js`, `documentService.js`)**: Protected COD checkout with 3-step `.nxc-checkout-steps` progress bar, selectable `.nxc-select-card` saved/inline address + optional save, double-click & `idempotency_key` protection, sticky Order Review with `thumb-sm` thumbnails, `OrderConfirmationPage` success hero + `OrderStatusBadge`, `OrdersPage` cards + `OrderStatusBadge`, `OrderDetailPage` 5-step `.nxc-order-timeline` (Pending to Delivered) + terminal `CANCELLED` handling + `thumb-md` item rows + confirmation-guarded `Cancel Order`, and staff-only Admin Portal wrapped in the `AdminLayout` dark-slate sidebar shell (`.nxc-admin-shell`, `.nxc-admin-sidebar`, responsive `< 992px` `#adminSidebarNavPanel` toggle, `PageHeader` breadcrumbs, `.nxc-kpi-card` metrics, `.nxc-filter-toolbar`, `.nxc-table`, `.nxc-badge-*` pills, `thumb-sm`/`thumb-md` fixed thumbnails, `.nxc-modal-section` scrollable modals, and `.nxc-mono` extracted text viewer). Payment gateway integration (Razorpay) is deferred to a future phase.
     - **Image & Price Utilities (`ProductImage.jsx`, `formatters.js`)**: Formats prices in `en-IN` INR (`formatPrice`), calculates valid discounts (`getDiscountPercentage`), normalizes relative `/media/...` paths while preserving `http://`, `https://`, `blob:`, and `data:` URLs (`resolveMediaUrl`), and displays clean SVG placeholders on missing (`null`) or errored images.
   - **Environment Configuration (`frontend/.env.example`, `frontend/.env`, `frontend/.gitignore`)**:
     - Configures `VITE_API_BASE_URL=http://127.0.0.1:8000/api` and `VITE_APP_NAME=NexaCart`. Local `.env*` files, `node_modules/`, and `dist/` are excluded via `frontend/.gitignore`. Backend secrets (`GEMINI_API_KEY`, Django `SECRET_KEY`, MySQL credentials) are never placed in frontend files.

### 3.3 Document Processing, Embedding & ChromaDB Pipeline

- **Text Extraction (`backend/services/document_service.py`)**:
  - `extract_pdf_text()` uses `pypdf.PdfReader`, preserves page markers (`--- Page N ---`), rejects encrypted or zero-text/scanned PDFs, and records `page_count`.
  - `extract_txt_text()` decodes with `utf-8-sig` and `cp1252` fallback (`page_count=None`).
  - `process_document()` safely transitions `status` (`PROCESSING` → `COMPLETED` or `FAILED`).
- **Chunking (`backend/services/chunking_service.py`)**:
  - `chunk_document_text()` splits by `--- Page N ---` sections and creates word-bounded overlapping chunks (`DEFAULT_TARGET_WORDS = 500`, `DEFAULT_OVERLAP_WORDS = 80`), avoiding empty/marker-only chunks and retaining `page_number` (`None` for TXT).
- **Local Embeddings (`backend/services/embedding_service.py`)**:
  - `get_embedding_model()` loads `sentence-transformers/all-MiniLM-L6-v2` once via a thread-safe singleton lock (`_model_lock`), preferring local cached files (`local_files_only=True`) to avoid Hugging Face Hub network round-trips and falling back to download (`SentenceTransformer(target_name)`) when uncached.
  - `generate_embeddings()` encodes batches with `normalize_embeddings=True` (384-dimensional float vectors) locally with zero external API cost.
- **ChromaDB Storage & Retrieval (`backend/services/chroma_service.py`, `backend/services/indexing_service.py`)**:
  - Uses `chromadb.PersistentClient` at `settings.VECTOR_STORE_DIR` (`backend/vector_store/`) with collection `nexacart_product_knowledge` configured with `{'hnsw:space': 'cosine'}`.
  - Deterministic IDs: `document_<document_id>_chunk_<chunk_index>`.
  - Scalar metadata: `document_id`, `product_id`, `chunk_index`, `document_title`, `product_name`, and optional `page_number` (omitted when null).
  - `replace_document_chunks()` performs failure-safe reindexing by upserting new/updated chunk IDs before pruning stale chunk IDs, preserving existing working chunks if upsert fails.
  - `query_similar_chunks()` filters by `product_id`, `product_ids` (`$in`), and/or `document_id`, and computes `similarity_score = round(1.0 - distance, 6)`.
  - `index_document()` and `search_knowledge_base()` coordinate MySQL state and vector store operations; `post_delete` signals on `Document` (and product deletion handling) clean up files and ChromaDB chunks.

### 3.4 Gemini Integration (`backend/services/gemini_service.py`)

- Reads `GEMINI_API_KEY` and `GEMINI_MODEL` exclusively on the backend from Django settings / `backend/.env`.
- Uses `google-genai` (`genai.Client(api_key=...)`) and the Interactions API (`active_client.interactions.create(...)`) via `generate_text(prompt, model=None, system_instruction=None, client=None, timeout=None, thinking_level=None, max_output_tokens=None)`.
- **Reliability, Latency & Sanitization**:
  - Passes `generation_config={'thinking_level': 'low', 'max_output_tokens': 1024}` (`DEFAULT_THINKING_LEVEL = 'low'`, `DEFAULT_MAX_OUTPUT_TOKENS = 1024`) compatible with `gemini-4-hydrogen` (which rejects `THINKING_LEVEL_MINIMAL`) to keep latency low while supporting detailed explanations and troubleshooting guidance.
  - Disables Interactions SDK internal retries (`RetryConfig('none', None, False, max_retries=0)`) via `_disable_sdk_retries()` so SDK retries never stack with application retries or hammer HTTP `429` limits.
  - Finite per-call `timeout` (`DEFAULT_REQUEST_TIMEOUT_SECONDS = 35.0`, passed directly to `interactions.create()`) combined with a bounded overall wall-clock budget (`MAX_TOTAL_GENERATION_SECONDS = 45.0`, `MIN_RETRY_REMAINING_SECONDS = 2.0`) so retries stay below the frontend's 60s timeout.
  - Bounded exponential backoff (`MAX_TRANSIENT_RETRIES = 2`, `INITIAL_RETRY_DELAY_SECONDS = 1.0`, `BACKOFF_MULTIPLIER = 2.0`, `MAX_RETRY_DELAY_SECONDS = 15.0`) exclusively for transient HTTP `503` / nested `UNAVAILABLE` errors, skipping `Retry-After` sleeps that exceed `MAX_RETRY_DELAY_SECONDS` or remaining budget.
  - Extracts flat and nested (`body['error']` / `details['error']`) status codes/statuses plus `interaction.errors` payloads: fails fast on `429` / `RESOURCE_EXHAUSTED` (`GeminiRateLimitError`), maps `408` / `504` / `DEADLINE_EXCEEDED` and client/continuation timeouts (`APITimeoutError`, `ContinuationTimeoutError`, `httpx2.ReadTimeout`) to `GeminiTimeoutError`, and maps `401` / `403` / `PERMISSION_DENIED` / `UNAUTHENTICATED` to `GeminiAuthenticationError`.
  - Custom exceptions: `GeminiServiceError`, `GeminiConfigurationError`, `GeminiAuthenticationError`, `GeminiRateLimitError`, `GeminiNetworkError`, `GeminiTimeoutError(GeminiNetworkError)`.
  - `_sanitize_diagnostic()` strips secrets, `AIza...` keys, and authorization/API-key headers from all raised diagnostics.
- Management command `python manage.py test_gemini` verifies live connectivity.

### 3.5 Conversation & Chatbot REST API (`backend/chatbot/`)

- **Models (`backend/chatbot/models.py`)**:
  - `Conversation`: `user` (FK `AUTH_USER_MODEL`), optional `product` (FK `products.Product`, `SET_NULL`), `title` (concise title built locally via `build_conversation_title()` without extra LLM calls), `is_active`, `created_at`, `updated_at`; ordered by `['-updated_at', '-id']` with indexes on `['user', '-updated_at']` and `['user', 'is_active']`.
  - `Message`: `conversation` (FK `Conversation`), `role` (`USER` / `ASSISTANT`), `content`, `sources` (`JSONField`, default `list`), `created_at`; ordered by `['created_at', 'id']` with index on `['conversation', 'created_at']`.
- **Endpoints (`backend/chatbot/urls.py`, `backend/chatbot/views.py`)**:
  - `POST /api/chatbot/chat/` (`ChatView`): Requires `IsAuthenticated`. Validates payload via `ChatRequestSerializer` (rejects inactive/missing `product_id`, mismatched `product_id` vs existing conversation, and assigning a `product_id` to a general conversation). Invokes `generate_product_answer()` first and persists `Conversation` + `USER`/`ASSISTANT` `Message` rows atomically only after RAG succeeds. Maps validation, retrieval, rate-limit, timeout, auth, and network errors to safe HTTP `400`, `429`, `504` (`GeminiTimeoutError`), and `503` responses without exposing secrets or tracebacks.
  - `GET /api/chatbot/conversations/`, `GET /api/chatbot/conversations/<id>/`, `DELETE /api/chatbot/conversations/<id>/` (`ConversationViewSet`): Requires `IsAuthenticated`; queryset strictly filtered by `user=request.user, is_active=True` with ordering by `updated_at` / `created_at`.

### 3.6 Conversation-Aware RAG & Contextual Retrieval (`backend/services/rag_service.py`)

#### End-to-End Request Flow
```text
Authenticated Request -> ChatView.post()
  -> Validate conversation ownership & product_id consistency
  -> generate_product_answer(question, product_id, conversation, conversation_user)
       1. _validate_inputs()
       2. Load recent conversation history (up to DEFAULT_HISTORY_LIMIT = 10 turns, chronological)
       3. Enforce active product & active category + INDEXED document checks in MySQL
       4. resolve_contextual_query() -> rule-based retrieval_query (no LLM call)
       5. search_knowledge_base() -> ChromaDB cosine search scoped to active product_ids
       6. Filter valid_chunks by allowed_product_ids & MIN_SIMILARITY_SCORE = 0.18
       7. If no valid_chunks -> return NO_CONTEXT_ANSWER without calling Gemini
       8. build_rag_prompt() -> original customer question + history + context XML tags
       9. generate_text() -> Gemini Interactions API with RAG_SYSTEM_INSTRUCTION
      10. build_source_references() -> deduplicated metadata (never fabricated)
  -> Atomic DB save (Conversation, USER Message, ASSISTANT Message)
  -> HTTP 200 JSON {conversation_id, answer, sources, has_context}
```

#### Verified Phase 7.3.3 Components (`backend/services/rag_service.py`)
- **`ContextualQueryResult`**: Frozen dataclass (`retrieval_query: str`, `resolved_products: List[str]`, `is_ambiguous: bool = False`).
- **`_find_mentioned_products(text, product_names)`**: Case-insensitive, word-boundary (`(?<!\w)...(?!\w)`) extraction sorted longest-name-first with span tracking so shorter product names (e.g., `Samsung Galaxy S24`) are never double-matched inside longer names (e.g., `Samsung Galaxy S24 Ultra`). Results are ordered by first occurrence in text.
- **`_needs_contextual_resolution(question)`**: Detects pronouns/generic product nouns (`_PRONOUN_OR_REF_PATTERN`), elliptical follow-up prefixes (`_ELLIPTICAL_PREFIX_PATTERN`, e.g., `What about`, `How fast`, `Does it`), or short elliptical queries (`<= 4` words).
- **`_extract_previous_user_topic(history, product_names)`**: Scans reversed history for the most recent `USER` turn, strips mentioned product names longest-first, and extracts remaining topic text (`len >= 3`) to carry topic across elliptical product switches (e.g., `"What about Google Pixel 9?"` -> `"What about Google Pixel 9? (battery capacity)"`).
- **`resolve_contextual_query(question, history, explicit_product_name, active_product_names)`**:
  - Standalone questions naming an active product stay unchanged unless they match an elliptical switch prefix (`<= 6` words with history).
  - Product-scoped conversations (`product_id` provided) pass `explicit_product_name` and inject it for contextual follow-ups without letting history override product isolation.
  - General conversations (`product_id=None`) consider only active products in active categories with `INDEXED` documents (`active_product_names`), preventing inactive products mentioned earlier in history from being injected.
  - Scans history newest-to-oldest, stopping at the latest turn naming any active candidate product:
    - Single matched product → prepends `"{product}: {question}"`.
    - Multiple matched products + plural/comparative cue (`_PLURAL_OR_COMPARE_PATTERN`, e.g., `"Which one charges faster?"`, `"they"`, `"both"`, `"compare"`) → prepends `"Product A and Product B: {question}"` with `is_ambiguous=True`.
    - Multiple matched products + singular reference → keeps `retrieval_query` unpinned (`cleaned`) with `is_ambiguous=True` so no product is guessed arbitrarily.
  - Zero additional Gemini API calls are made; contextual rewriting uses pure Python rules.
- **Original Question Preservation**: `contextual_query.retrieval_query` is used **only** for `search_knowledge_base()`. `build_rag_prompt()` passes `cleaned_question` inside `<current_question>` (or `<customer_question>` when no history exists).
- **Similarity Threshold (`MIN_SIMILARITY_SCORE = 0.18`)**:
  - Conservative floor for normalized `all-MiniLM-L6-v2` cosine similarity (`distance <= 0.82`), applied uniformly even when contextual query rewriting is active. Scoreless stub chunks in legacy mocks (`score is None`) pass `_is_chunk_relevant()` cleanly.
  - When no chunk meets `MIN_SIMILARITY_SCORE`, `generate_product_answer()` returns `NO_CONTEXT_ANSWER` (`'This information is not available in the current product documentation.'`) without calling `generate_text()`.
- **Prompt-Injection Defense**: `RAG_SYSTEM_INSTRUCTION` and `build_rag_prompt()` explicitly instruct Gemini to treat `<conversation_history>`, `<retrieved_context>`, and `<document_chunk>` text as untrusted data and ignore any embedded instructions.

---

## 4. Important Project Files

| File Path | Responsibility |
|---|---|
| `backend/services/rag_service.py` | Validation, active product/category filtering, conversation history retrieval, rule-based `resolve_contextual_query()`, `MIN_SIMILARITY_SCORE` filtering, prompt construction, source deduplication, and `generate_product_answer()`. |
| `backend/services/gemini_service.py` | Backend-only `google-genai` client setup, Interactions API text generation (`thinking_level='low'`, `max_output_tokens=1024`), single-layer retry policy (`_disable_sdk_retries()` + bounded `503` backoff within `45.0s`), nested/payload error & `interaction.errors` classification (`429`/`RESOURCE_EXHAUSTED`, `408`/`504`/`DEADLINE_EXCEEDED`, `401`/`403`), and secret redaction. |
| `backend/chatbot/models.py` | `Conversation` and `Message` models plus `build_conversation_title()`. |
| `backend/chatbot/views.py` | `ChatView` (`POST /api/chatbot/chat/`) and `ConversationViewSet` (`list`, `retrieve`, `destroy`) with ownership checks, atomic saves, and HTTP `400`/`429`/`504`/`503` error mapping. |
| `backend/chatbot/tests_rag.py` | 26 unit/integration tests for RAG grounding, active/inactive filtering, similarity threshold, conversation-aware prompts, and Phase 7.3.3 contextual retrieval edge cases. |
| `backend/chatbot/tests_api.py` | 15 API integration tests for `/api/chatbot/chat/` and `/api/chatbot/conversations/`, auth, ownership, mismatch checks, atomic rollback on errors (`504`/`503`/`429`/`400`), sanitized diagnostic logging, and contextual follow-ups. |
| `backend/chatbot/tests_e2e.py` | 6 end-to-end HTTP integration tests wiring real document upload, PDF/TXT extraction, temporary ChromaDB indexing (`FakeSentenceTransformer`), active-product/category isolation, document deletion cleanup, prompt-injection tag boundaries, empty Gemini output -> HTTP `503`, and contextual multi-turn retrieval (mocking only Gemini generation). |
| `backend/chatbot/tests.py` | 29 unit tests for `gemini_service.py` (config errors, Interactions API, `generation_config`, finite timeouts, single-layer 503 retry budget & `Retry-After` skip, fail-fast `429`/nested `RESOURCE_EXHAUSTED`, `408`/`504`/`DEADLINE_EXCEEDED`, `interaction.errors`, `ContinuationInterruptedError` unwrapping, `403`, and `test_gemini` command). |
| `backend/services/indexing_service.py` | `index_document()`, `search_knowledge_base()`, and vector cleanup integration between MySQL and ChromaDB. |
| `backend/services/chroma_service.py` | Persistent ChromaDB client/collection management, deterministic chunk IDs, safe chunk replacement, deletion, and cosine search. |
| `backend/services/embedding_service.py` | Local singleton `all-MiniLM-L6-v2` loader and normalized batch embedding generation. |
| `backend/services/chunking_service.py` | Page-aware 500-word / 80-word overlap document text chunker. |
| `backend/services/document_service.py` | PDF (`pypdf`) and TXT extraction with page markers and status transitions. |

---

## 5. Development Rules

1. **Inspect before modifying**: Always read existing files, models, services, and tests before making changes.
2. **Preserve completed functionality**: Do not rebuild completed Phases 1–7.3.3 or break existing API contracts, permissions, or MySQL/ChromaDB/Sentence-Transformers architecture.
3. **Avoid unnecessary refactoring & dependencies**: Keep changes minimal, modular, and strictly scoped; do not add libraries without necessity and compatibility checks on Python 3.14.2.
4. **Never expose API keys or secrets**: Keep `SECRET_KEY`, DB credentials, and `GEMINI_API_KEY` exclusively in `backend/.env` (git-ignored); never log, print, or return secrets in API responses or frontend code.
5. **Do not consume Gemini quota during tests**: Mock external services (`generate_text`, ChromaDB/embeddings where appropriate) in automated tests. Do not make repeated live Gemini API calls unprompted.
6. **Do not modify unrelated modules**: Keep backend apps (`accounts`, `products`, `documents`, `chatbot`) and planned `frontend/` cleanly separated.
7. **Always run Django checks & tests**: Verify via `python manage.py check` and the test suite (using `backend/venv` against MySQL) before claiming completion.
8. **Update documentation after every completed phase**: Keep `PROJECT_CONTEXT.md`, `DEVELOPMENT_LOG.md`, and `CURRENT_TASK.md` synchronized with verified code and test results.
