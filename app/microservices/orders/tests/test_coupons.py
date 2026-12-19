import json

import httpx
import pytest
from sqlalchemy import create_engine, inspect, text

from src import database
from tests.helpers import (
    BOGOTA_SHIPPING,
    INTERNAL_HEADERS,
    NOTIFICATIONS_URL,
    checkout_order,
    create_cart_with_item,
    mock_release_ok,
    mock_reserve_conflict,
)

PERSON = {"name": "Ana Pérez", "email": "Ana@Example.com", "phone": "+57 300 999 8877", "password": "girasol-lento-42", "consent": True}
LOGIN = {"identifier": "ana@example.com", "password": "girasol-lento-42"}


def mock_email(respx_mock, status="sent"):
    return respx_mock.post(f"{NOTIFICATIONS_URL}/events/coupon-issued").mock(
        return_value=httpx.Response(201, json={"status": status})
    )


async def issue(client, respx_mock, **person) -> str:
    """Create an account, stay signed in on the client, and return the emailed code."""
    route = mock_email(respx_mock)
    resp = await client.post("/customers/register", json={**PERSON, **person})
    assert resp.status_code == 201, resp.text
    client.headers["X-Customer-Token"] = resp.json()["token"]
    return json.loads(route.calls.last.request.content)["code"]


async def test_creating_an_account_emails_the_coupon(client, respx_mock):
    route = mock_email(respx_mock)
    resp = await client.post("/customers/register", json=PERSON)
    event = json.loads(route.calls.last.request.content)
    assert event["email"] == "ana@example.com"
    assert event["percent"] == 5
    assert resp.json()["customer"]["coupon"]["email_sent"] is True


async def test_an_email_gets_one_account_and_one_coupon(client, respx_mock):
    await issue(client, respx_mock)
    again = await client.post("/customers/register", json=PERSON)
    assert again.status_code == 409
    assert (await client.get("/customers", headers=INTERNAL_HEADERS)).json()["total"] == 1


async def test_login_and_logout(client, respx_mock):
    await issue(client, respx_mock)
    del client.headers["X-Customer-Token"]
    assert (await client.get("/customers/me")).status_code == 401
    assert (await client.post("/customers/login", json={**LOGIN, "password": "otra-clave"})).status_code == 401
    assert (await client.post("/customers/login", json={**LOGIN, "identifier": "x@example.com"})).status_code == 401
    token = (await client.post("/customers/login", json={**LOGIN, "identifier": "300 999 8877"})).json()["token"]
    headers = {"X-Customer-Token": token}
    assert (await client.get("/customers/me", headers=headers)).json()["email"] == "ana@example.com"
    assert (await client.post("/customers/logout", headers=headers)).status_code == 204
    assert (await client.get("/customers/me", headers=headers)).status_code == 401


async def test_failed_email_keeps_the_account_and_can_be_retried(client, respx_mock):
    mock_email(respx_mock, status="skipped")
    resp = await client.post("/customers/register", json=PERSON)
    assert resp.status_code == 201
    assert resp.json()["customer"]["coupon"]["email_sent"] is False
    headers = {"X-Customer-Token": resp.json()["token"]}
    assert (await client.post("/customers/coupon", headers=headers)).status_code == 503
    mock_email(respx_mock)
    assert (await client.post("/customers/coupon", headers=headers)).status_code == 200
    assert (await client.post("/customers/coupon", headers=headers)).status_code == 429


@pytest.mark.parametrize("bad", [{"consent": False}, {"email": "nope"}, {"name": " "}, {"password": "corta"}, {"password": "colombia2026"}, {"password": "3009998877x"}, {"phone": "123"}])
async def test_register_validates(client, bad):
    assert (await client.post("/customers/register", json={**PERSON, **bad})).status_code == 422


async def test_five_wrong_passwords_lock_the_account(client, respx_mock):
    await issue(client, respx_mock)
    for _ in range(5):
        assert (await client.post("/customers/login", json={**LOGIN, "password": "no"})).status_code == 401
    assert (await client.post("/customers/login", json=LOGIN)).status_code == 423


async def test_guests_get_no_discount(client, respx_mock):
    await issue(client, respx_mock)
    del client.headers["X-Customer-Token"]
    token = await create_cart_with_item(client, respx_mock)
    assert (await client.post("/coupons/check", json={"cart_token": token})).json()["discount"] == 0
    assert (await checkout_order(client, respx_mock, token)).json()["order"]["discount"] == 0


async def test_customers_are_internal(client):
    assert (await client.get("/customers")).status_code == 401


async def test_coupon_applies_by_itself_to_the_first_purchase_only(client, respx_mock):
    code = await issue(client, respx_mock)
    token = await create_cart_with_item(client, respx_mock, quantity=2, price=45900)
    preview = await client.post("/coupons/check", json={"cart_token": token})
    assert preview.json() == {"percent": 5, "discount": 4500, "total": 87300}

    order = (await checkout_order(client, respx_mock, token)).json()["order"]
    assert (order["subtotal"], order["discount"], order["total"]) == (91800, 4500, 87300 + BOGOTA_SHIPPING)
    assert order["coupon_code"] == code

    token = await create_cart_with_item(client, respx_mock)
    assert (await checkout_order(client, respx_mock, token)).json()["order"]["discount"] == 0
    mine = (await client.get("/customers/orders")).json()["items"]
    assert len(mine) == 2 and mine[1]["code"] == order["code"]
    assert "customer_phone" not in mine[0]


async def test_a_phone_that_already_bought_gets_no_coupon(client, respx_mock):
    token = await create_cart_with_item(client, respx_mock)
    await checkout_order(client, respx_mock, token, customer_phone="+57 300 999 8877")
    await issue(client, respx_mock)
    assert (await client.get("/customers/me")).json()["coupon"]["status"] == "not_first"


async def test_cancelling_returns_the_coupon(client, respx_mock):
    await issue(client, respx_mock)
    token = await create_cart_with_item(client, respx_mock)
    order = (await checkout_order(client, respx_mock, token)).json()["order"]
    assert (await client.get("/customers/me")).json()["coupon"]["status"] == "used"
    mock_release_ok(respx_mock)
    await client.patch(f"/orders/{order['id']}/status", json={"status": "cancelled"}, headers=INTERNAL_HEADERS)
    assert (await client.get("/customers/me")).json()["coupon"]["status"] == "active"


async def test_stock_conflict_does_not_use_the_coupon(client, respx_mock):
    await issue(client, respx_mock)
    token = await create_cart_with_item(client, respx_mock)
    mock_reserve_conflict(respx_mock, ["VW-158"])
    resp = await client.post(
        "/orders",
        json={
            "cart_token": token,
            "customer_name": "Ana",
            "customer_phone": "3001112222",
            "customer_city": "Pasto",
            "customer_address": "Calle 1 # 2-3",
        },
    )
    assert resp.status_code == 409
    assert (await client.get("/customers/me")).json()["coupon"]["status"] == "active"


async def test_excluded_product_gets_no_discount(client, respx_mock):
    await issue(client, respx_mock)
    token = await create_cart_with_item(client, respx_mock, ref="PP-001", price=80000)
    assert (await client.post("/coupons/check", json={"cart_token": token})).json()["discount"] == 0
    assert (await checkout_order(client, respx_mock, token, ref="PP-001")).json()["order"]["discount"] == 0
    assert (await client.get("/customers/me")).json()["coupon"]["status"] == "not_first"


async def test_checkout_requires_an_address(client, respx_mock):
    token = await create_cart_with_item(client, respx_mock)
    resp = await checkout_order(client, respx_mock, token, customer_address=" ")
    assert resp.status_code == 422


def test_existing_orders_table_gets_the_new_columns():
    engine = create_engine("sqlite://")
    with engine.begin() as conn:
        conn.execute(text("CREATE TABLE orders (id INTEGER PRIMARY KEY)"))
        conn.execute(text("INSERT INTO orders (id) VALUES (2)"))
        database._add_missing_columns(conn)
        database._add_missing_columns(conn)
        names = {c["name"] for c in inspect(conn).get_columns("orders")}
        assert {"customer_address", "discount", "coupon_code"} <= names
        assert conn.execute(text("SELECT discount FROM orders")).scalar() == 0
