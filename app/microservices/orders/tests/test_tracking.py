from sqlalchemy import text

from src.database import engine, init_db
from tests.conftest import INTERNAL_HEADERS
from tests.helpers import checkout_order, create_cart_with_item


async def _create_order(client, respx_mock, phone="300 111 2222"):
    token = await create_cart_with_item(client, respx_mock, ref="VW-158", quantity=1, price=45000)
    resp = await checkout_order(client, respx_mock, token, customer_phone=phone)
    return resp.json()["order"]


async def test_track_order_with_matching_phone(client, respx_mock):
    order = await _create_order(client, respx_mock)
    resp = await client.get(f"/orders/track/{order['code']}", params={"phone": "3001112222"})
    assert resp.status_code == 200
    assert resp.json()["code"] == order["code"]


async def test_track_order_with_wrong_phone_404(client, respx_mock):
    order = await _create_order(client, respx_mock)
    resp = await client.get(f"/orders/track/{order['code']}", params={"phone": "9999999999"})
    assert resp.status_code == 404
    assert resp.json() == {"error": "Pedido no encontrado"}


async def test_track_unknown_code_404(client):
    resp = await client.get("/orders/track/SI-999999", params={"phone": "3001112222"})
    assert resp.status_code == 404


async def test_track_accepts_the_phone_with_country_code(client, respx_mock):
    order = await _create_order(client, respx_mock)
    resp = await client.get(f"/orders/track/{order['code']}", params={"phone": "+57 300 111 2222"})
    assert resp.status_code == 200


async def test_tracking_never_exposes_personal_data(client, respx_mock):
    order = await _create_order(client, respx_mock)
    body = (await client.get(f"/orders/track/{order['code']}", params={"phone": "3001112222"})).json()
    assert not [key for key in body if key.startswith("customer_")]
    assert "notes" not in body


async def test_track_with_only_the_tracking_code(client, respx_mock):
    order = await _create_order(client, respx_mock)
    assert order["tracking_code"].startswith(f"{order['code']}-")
    resp = await client.get(f"/orders/track/{order['tracking_code']}")
    assert resp.status_code == 200
    assert resp.json()["status"] == "pending"


async def test_status_changes_show_up_with_the_tracking_code(client, respx_mock):
    order = await _create_order(client, respx_mock)
    await client.patch(f"/orders/{order['id']}/status", json={"status": "shipped"}, headers=INTERNAL_HEADERS)
    body = (await client.get(f"/orders/track/{order['tracking_code']}")).json()
    assert body["status"] == "shipped"
    assert [entry["to_status"] for entry in body["history"]] == ["pending", "shipped"]


async def test_a_guessed_code_is_not_found(client, respx_mock):
    order = await _create_order(client, respx_mock)
    for code in (order["code"], f"{order['code']}-222222", f"{order['code']}-", "SI-x"):
        assert (await client.get(f"/orders/track/{code}")).status_code == 404
    # The random part of one order does not open another, even with the phone.
    other = await _create_order(client, respx_mock)
    mixed = f"{other['code']}-{order['tracking_code'][-6:]}"
    assert (await client.get(f"/orders/track/{mixed}", params={"phone": "3001112222"})).status_code == 404


async def test_orders_from_before_tracking_codes_get_one(client, respx_mock):
    order = await _create_order(client, respx_mock)
    async with engine.begin() as conn:
        await conn.execute(text("UPDATE orders SET tracking_key = NULL"))
    await init_db()
    resp = await client.get(f"/orders/track/{order['code']}", params={"phone": "3001112222"})
    code = resp.json()["tracking_code"]
    assert code != order["tracking_code"] and "None" not in code
    assert (await client.get(f"/orders/track/{code}")).status_code == 200
