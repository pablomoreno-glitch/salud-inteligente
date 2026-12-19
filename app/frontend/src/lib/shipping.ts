import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { formatPrice } from "./format";
import type { Cart, Order, ShippingQuote } from "../types";

export interface Coordinates {
  latitude: number;
  longitude: number;
}

/** Municipalities we deliver to, such as "Pasto, Nariño". */
export function useShippingCities() {
  return useQuery({
    queryKey: ["shipping", "cities"],
    queryFn: () => api.get<{ items: string[] }>("/v1/shipping/cities"),
    select: (data) => data.items,
    staleTime: Infinity,
  });
}

/** The value once it has stopped changing, so typing a city does not ask for a rate per letter. */
export function useSettled<T>(value: T, ms = 400): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/** What delivering the cart costs. Asks again when the products, the city or the location change. */
export function useShippingQuote(cart: Cart | undefined, city: string, location: Coordinates | null) {
  const contents = cart?.items.map((item) => `${item.ref}:${item.quantity}`).join();
  return useQuery({
    queryKey: ["shipping", "quote", cart?.token, contents, city, location],
    queryFn: () =>
      api.post<ShippingQuote>("/v1/shipping/quote", {
        cart_token: cart!.token,
        customer_city: city,
        ...location,
      }),
    enabled: !!cart && cart.items.length > 0 && city.length >= 2,
    staleTime: 60 * 1000,
  });
}

/** The delivery line of an order, or null on orders placed before we charged for it. */
export function shippingLabel(order: Pick<Order, "shipping_cost" | "shipping_zone">): string | null {
  if (order.shipping_cost != null) return formatPrice(order.shipping_cost);
  return order.shipping_zone ? "Por confirmar" : null;
}

/** Google Maps directions to an order, from wherever the courier is. */
export function routeUrl(
  order: Pick<Order, "latitude" | "longitude" | "customer_address" | "customer_neighborhood" | "customer_city">,
): string {
  const destination =
    order.latitude != null && order.longitude != null
      ? `${order.latitude},${order.longitude}`
      : [order.customer_address, order.customer_neighborhood, order.customer_city, "Colombia"].filter(Boolean).join(", ");
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}
