import logging

import httpx

from src.config import settings

logger = logging.getLogger("orders.clients")

TIMEOUT = 5.0


def _headers() -> dict[str, str]:
    return {"X-Internal-Token": settings.INTERNAL_TOKEN}


class StockConflict(Exception):
    """Raised when inventory cannot reserve stock for one or more refs."""

    def __init__(self, refs: list[str]):
        self.refs = refs
        super().__init__(f"Stock insuficiente para: {', '.join(refs)}")


async def get_products_by_refs(refs: list[str]) -> list[dict]:
    """Fetch product snapshots for a set of refs from the catalog service."""
    if not refs:
        return []
    async with httpx.AsyncClient(timeout=TIMEOUT) as client:
        response = await client.get(
            f"{settings.CATALOG_URL}/products/by-refs",
            params={"refs": ",".join(refs)},
            headers=_headers(),
        )
        response.raise_for_status()
        return response.json()


async def reserve_stock(order_code: str, items: list[dict]) -> None:
    """Reserve stock for an order. Raises StockConflict on 409, propagates other errors."""
    async with httpx.AsyncClient(timeout=TIMEOUT) as client:
        response = await client.post(
            f"{settings.INVENTORY_URL}/stock/reserve",
            json={"order_code": order_code, "items": items},
            headers=_headers(),
        )
        if response.status_code == 409:
            body = response.json()
            raise StockConflict(body.get("refs", []))
        response.raise_for_status()


async def release_stock(order_code: str) -> None:
    """Compensating call: release whatever stock the order had reserved. Best-effort."""
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            response = await client.post(
                f"{settings.INVENTORY_URL}/stock/release",
                json={"order_code": order_code},
                headers=_headers(),
            )
            response.raise_for_status()
    except httpx.HTTPError as exc:
        logger.error("No se pudo liberar el stock del pedido %s: %s", order_code, exc)


async def get_whatsapp_number() -> str | None:
    """Fetch the configured business WhatsApp number. Never raises: returns None if unreachable."""
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            response = await client.get(f"{settings.BUSINESS_URL}/contacts", headers=_headers())
            response.raise_for_status()
            return response.json().get("whatsapp")
    except httpx.HTTPError as exc:
        logger.warning("No se pudo obtener el WhatsApp del negocio: %s", exc)
        return None


async def notify_order_created(order: dict) -> None:
    """Tell the notifications service about a new order (it texts the business).

    Runs after the response is sent. Never raises: an SMS problem must never
    affect a customer's order.
    """
    event = {
        "order_code": order["code"],
        "customer_name": order["customer_name"],
        "customer_phone": order["customer_phone"],
        "customer_city": order["customer_city"],
        "customer_address": order["customer_address"],
        "customer_neighborhood": order["customer_neighborhood"],
        "items": [{"name": i["name"], "quantity": i["quantity"]} for i in order["items"]],
        "total": order["total"],
        "has_unpriced": order["has_unpriced"],
    }
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.post(
                f"{settings.NOTIFICATIONS_URL}/events/order-created", json=event, headers=_headers()
            )
            response.raise_for_status()
    except Exception as exc:  # noqa: BLE001 - fire-and-forget by design
        logger.warning("No se pudo notificar el pedido %s: %s", order["code"], exc)


async def send_coupon_email(name: str, email: str, code: str, percent: int, expires_on: str) -> bool:
    """Ask the notifications service to email a coupon. True only if it was really sent."""
    event = {"name": name, "email": email, "code": code, "percent": percent, "expires_on": expires_on}
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                f"{settings.NOTIFICATIONS_URL}/events/coupon-issued", json=event, headers=_headers()
            )
            response.raise_for_status()
            return response.json().get("status") == "sent"
    except Exception as exc:  # noqa: BLE001 - the caller reports "not sent" to the customer
        logger.warning("No se pudo enviar el cupón por correo: %s", exc)
        return False
