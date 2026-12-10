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
