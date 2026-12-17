import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useAuth } from '../hooks/useAuth';
import {
  addCartItem,
  clearUserCart,
  getCart,
  removeCartItem,
  updateCartItem,
} from '../services/cartService';

export const CartContext = createContext(null);

const EMPTY_CART = {
  id: null,
  items: [],
  total_items: 0,
  subtotal: '0.00',
  total: '0.00',
  updated_at: null,
};

function normalizeCartPayload(data) {
  if (!data || typeof data !== 'object') {
    return EMPTY_CART;
  }
  return {
    id: data.id ?? null,
    items: Array.isArray(data.items) ? data.items : [],
    total_items: Number(data.total_items ?? 0),
    subtotal: data.subtotal ?? '0.00',
    total: data.total ?? '0.00',
    updated_at: data.updated_at ?? null,
  };
}

export function CartProvider({ children }) {
  const { user, isAuthenticated, isInitializing } = useAuth();
  const userId = user?.id ?? null;

  const [cart, setCart] = useState(EMPTY_CART);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  const activeUserIdRef = useRef(userId);
  const loadedUserIdRef = useRef(null);
  const inFlightPromiseRef = useRef(null);

  const resetCartState = useCallback(() => {
    setCart(EMPTY_CART);
    setError(null);
    setIsLoading(false);
    loadedUserIdRef.current = null;
    inFlightPromiseRef.current = null;
  }, []);

  const refreshCart = useCallback(
    async ({ force = true } = {}) => {
      if (!isAuthenticated || !userId) {
        resetCartState();
        return EMPTY_CART;
      }

      if (!force && loadedUserIdRef.current === userId) {
        return cart;
      }

      if (inFlightPromiseRef.current && activeUserIdRef.current === userId) {
        return inFlightPromiseRef.current;
      }

      setIsLoading(true);
      setError(null);

      const targetUserId = userId;
      const request = getCart()
        .then((data) => {
          const normalized = normalizeCartPayload(data);
          if (activeUserIdRef.current === targetUserId) {
            setCart(normalized);
            loadedUserIdRef.current = targetUserId;
          }
          return normalized;
        })
        .catch((err) => {
          const message = err?.message || 'Unable to load shopping cart.';
          if (activeUserIdRef.current === targetUserId) {
            setError(message);
          }
          throw err;
        })
        .finally(() => {
          if (inFlightPromiseRef.current === request) {
            inFlightPromiseRef.current = null;
          }
          if (activeUserIdRef.current === targetUserId) {
            setIsLoading(false);
          }
        });

      inFlightPromiseRef.current = request;
      return request;
    },
    [cart, isAuthenticated, resetCartState, userId]
  );

  useEffect(() => {
    activeUserIdRef.current = userId;

    if (isInitializing) {
      return;
    }

    if (!isAuthenticated || !userId) {
      resetCartState();
      return;
    }

    // Clear previous user's cart immediately if user switched accounts.
    if (loadedUserIdRef.current !== null && loadedUserIdRef.current !== userId) {
      setCart(EMPTY_CART);
      setError(null);
      loadedUserIdRef.current = null;
      inFlightPromiseRef.current = null;
    }

    if (loadedUserIdRef.current !== userId && !inFlightPromiseRef.current) {
      refreshCart({ force: true }).catch(() => {
        // Error state already captured in context.
      });
    }
  }, [isAuthenticated, isInitializing, refreshCart, resetCartState, userId]);

  const runCartMutation = useCallback(async (mutationFn) => {
    setIsLoading(true);
    setError(null);
    const targetUserId = activeUserIdRef.current;
    try {
      const data = await mutationFn();
      const normalized = normalizeCartPayload(data);
      if (activeUserIdRef.current === targetUserId) {
        setCart(normalized);
        loadedUserIdRef.current = targetUserId;
      }
      return normalized;
    } catch (err) {
      const message = err?.message || 'Cart update failed. Please try again.';
      if (activeUserIdRef.current === targetUserId) {
        setError(message);
      }
      throw err;
    } finally {
      if (activeUserIdRef.current === targetUserId) {
        setIsLoading(false);
      }
    }
  }, []);

  const addItem = useCallback(
    async (productId, quantity = 1) => {
      return runCartMutation(() => addCartItem(productId, quantity));
    },
    [runCartMutation]
  );

  const updateQuantity = useCallback(
    async (itemId, quantity) => {
      return runCartMutation(() => updateCartItem(itemId, quantity));
    },
    [runCartMutation]
  );

  const removeItem = useCallback(
    async (itemId) => {
      return runCartMutation(() => removeCartItem(itemId));
    },
    [runCartMutation]
  );

  const clearCart = useCallback(async () => {
    return runCartMutation(() => clearUserCart());
  }, [runCartMutation]);

  const isPendingInitialLoad = Boolean(
    !isInitializing &&
      isAuthenticated &&
      userId &&
      loadedUserIdRef.current !== userId &&
      !error
  );

  const value = useMemo(
    () => ({
      items: cart.items,
      totalItems: cart.total_items,
      subtotal: cart.subtotal,
      total: cart.total,
      isLoading: isLoading || isPendingInitialLoad,
      error,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      refreshCart,
    }),
    [
      addItem,
      cart.items,
      cart.subtotal,
      cart.total,
      cart.total_items,
      clearCart,
      error,
      isLoading,
      isPendingInitialLoad,
      refreshCart,
      removeItem,
      updateQuantity,
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
