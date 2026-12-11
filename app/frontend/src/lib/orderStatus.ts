import type { OrderStatus } from "../types";

export const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "Recibido",
  confirmed: "Confirmado",
  preparing: "En preparación",
  shipped: "En camino",
  delivered: "Entregado",
  cancelled: "Cancelado",
};

/** The normal life of an order, in order. Cancelled is outside the line. */
export const STATUS_STEPS: OrderStatus[] = ["pending", "confirmed", "preparing", "shipped", "delivered"];

/** What each status means for the customer. */
export const STATUS_DETAILS: Record<OrderStatus, string> = {
  pending: "Recibimos tu pedido y te contactaremos para confirmarlo.",
  confirmed: "Tu pedido está confirmado. Vamos a gestionar la compra de tus productos.",
  preparing: "Estamos consiguiendo y alistando tus productos.",
  shipped: "Tu pedido va hacia la dirección que nos diste. Ten listo el pago.",
  delivered: "Tu pedido fue entregado. ¡Gracias por tu compra!",
  cancelled: "Este pedido fue cancelado. Escríbenos si tienes dudas.",
};

export function isFinal(status: OrderStatus): boolean {
  return status === "delivered" || status === "cancelled";
}

/** A wa.me link to a Colombian customer's phone, with the message already written. */
export function customerWhatsappUrl(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, "");
  const international = digits.length === 10 ? `57${digits}` : digits;
  return `https://wa.me/${international}?text=${encodeURIComponent(message)}`;
}

/** The link a customer follows an order with. */
export function trackingUrl(trackingCode: string): string {
  return `${window.location.origin}/seguimiento?codigo=${trackingCode}`;
}

/**
 * "si 12", "12" and "SI-000012" all mean the same order. With its random part
 * ("SI-000012-K7QF9M") the code is complete and needs no phone.
 */
export function parseTrackingCode(raw: string): { code: string; complete: boolean } | null {
  const match = /^(?:SI)?[\s-]*(\d{1,6})[\s-]*([2-9A-Z]{6})?$/.exec(raw.trim().toUpperCase());
  if (!match) return null;
  const code = `SI-${match[1].padStart(6, "0")}`;
  return match[2] ? { code: `${code}-${match[2]}`, complete: true } : { code, complete: false };
}
