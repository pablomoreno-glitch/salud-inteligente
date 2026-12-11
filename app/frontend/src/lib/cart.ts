import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { trackEvent } from "./analytics";
import { api, ApiError } from "./api";
import { customerQueryKey } from "./customer";
import type { Cart, CartSource, CheckoutResponse, CouponPreview } from "../types";

const CART_TOKEN_KEY = "si_cart_token";

export function getCartToken(): string | null {
  try {
    return localStorage.getItem(CART_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setCartToken(token: string | null) {
  try {
    if (token) {
      localStorage.setItem(CART_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(CART_TOKEN_KEY);
    }
  } catch {
    // ignore storage failures
  }
}

async function createCart(): Promise<Cart> {
  const cart = await api.post<Cart>("/v1/cart");
  setCartToken(cart.token);
  return cart;
}

async function fetchOrCreateCart(): Promise<Cart> {
  const token = getCartToken();
  if (!token) {
    return createCart();
  }
  try {
    return await api.get<Cart>(`/v1/cart/${token}`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return createCart();
    }
    throw error;
  }
}

export const cartQueryKey = ["cart"] as const;

export function useCart() {
  return useQuery({
    queryKey: cartQueryKey,
    queryFn: fetchOrCreateCart,
    staleTime: 0,
  });
}

async function ensureToken(): Promise<string> {
  const token = getCartToken();
  if (token) return token;
  const cart = await createCart();
  return cart.token;
}

export function useSetCartItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      ref: string;
      quantity: number;
      source?: CartSource;
      /** Only for the visit analytics label; the API is keyed by ref. */
      slug?: string;
    }) => {
      const token = await ensureToken();
      try {
        return await api.put<Cart>(`/v1/cart/${token}/items/${input.ref}`, {
          quantity: input.quantity,
          source: input.source ?? "catalog",
        });
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          const cart = await createCart();
          return api.put<Cart>(`/v1/cart/${cart.token}/items/${input.ref}`, {
            quantity: input.quantity,
            source: input.source ?? "catalog",
          });
        }
        throw error;
      }
    },
    onSuccess: (cart, input) => {
      // Only a product newly added to the cart counts, not a quantity change on the cart page.
      const before = queryClient.getQueryData<Cart>(cartQueryKey);
      if (!before?.items.some((item) => item.ref === input.ref)) {
        trackEvent("cart_add", input.slug ?? input.ref);
      }
      queryClient.setQueryData(cartQueryKey, cart);
    },
  });
}

export function useRemoveCartItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ref: string) => {
      const token = await ensureToken();
      return api.delete<Cart>(`/v1/cart/${token}/items/${ref}`);
    },
    onSuccess: (cart) => {
      queryClient.setQueryData(cartQueryKey, cart);
    },
  });
}

export function useClearCart() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const token = await ensureToken();
      return api.delete<Cart>(`/v1/cart/${token}/items`);
    },
    onSuccess: (cart) => {
      queryClient.setQueryData(cartQueryKey, cart);
    },
  });
}

/** What the signed-in customer's coupon takes off the current cart. */
export function useCouponPreview(cart: Cart | undefined, signedIn: boolean) {
  return useQuery({
    queryKey: ["coupon", cart?.token, cart?.subtotal],
    queryFn: () => api.post<CouponPreview>("/v1/coupons/check", { cart_token: cart!.token }),
    enabled: signedIn && !!cart && cart.items.length > 0,
    staleTime: 0,
  });
}

export function useCheckout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      customer_name: string;
      customer_phone: string;
      customer_city: string;
      customer_address: string;
      customer_neighborhood?: string;
      latitude?: number;
      longitude?: number;
      notes?: string;
    }) => {
      const token = await ensureToken();
      return api.post<CheckoutResponse>("/v1/orders", {
        cart_token: token,
        ...input,
      });
    },
    onSuccess: () => {
      setCartToken(null);
      queryClient.invalidateQueries({ queryKey: cartQueryKey });
      queryClient.invalidateQueries({ queryKey: customerQueryKey });
    },
  });
}
