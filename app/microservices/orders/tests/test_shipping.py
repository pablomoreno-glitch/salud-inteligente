from urllib.parse import unquote

import pytest

from src.config import Settings
from src.shipping import all_cities, find_city, local_cost, national_cost, quote
from tests.helpers import INTERNAL_HEADERS, checkout_order, create_cart_with_item, make_product, mock_by_refs

FAR_NORTH_OF_PASTO = {"latitude": 1.2500, "longitude": -77.2600}


@pytest.mark.parametrize("text", ["Pasto", " pasto ", "PASTO, NARIÑO", "Pasto, Narino", "San Juan de Pasto"])
def test_pasto_is_found_however_it_is_typed(text):
    assert find_city(text).code == "52001"


@pytest.mark.parametrize(
    ("text", "code"),
    [
        ("bogota", "11001"),
        ("Bogotá D.C.", "11001"),
        ("Cali", "76001"),
        ("Cúcuta", "54001"),
        ("Cartagena", "13001"),
        ("Tumaco", "52835"),
        ("Armenia", "63001"),
        ("La Unión, Nariño", "52399"),
    ],
)
def test_other_cities(text, code):
    assert find_city(text).code == code


@pytest.mark.parametrize("text", ["La Unión", "Narnia", "", "Quito"])
def test_unknown_or_repeated_names_are_not_guessed(text):
    assert find_city(text) is None


def test_every_label_finds_its_own_city_and_fits_in_an_order():
    for city in all_cities():
        assert find_city(city.label) == city
        assert len(city.label) <= 60


@pytest.mark.parametrize(
    ("km", "grams", "cost"),
    [
        (0, 300, 5000),
        (1, 2000, 5000),
        (3, 300, 6000),
        (4, 300, 6500),
        (1, 2001, 5500),
        (12, 300, 10000),
        (5, 50000, 10000),
    ],
)
def test_pasto_rate_grows_with_distance_and_weight_between_5k_and_10k(km, grams, cost):
    assert local_cost(km, grams) == cost


@pytest.mark.parametrize(
    ("km", "grams", "cost"),
    [
        (80, 500, 10000),
        (250, 1000, 14000),
        (250, 1001, 17000),
        (500, 500, 17000),
        (900, 500, 20000),
        (2000, 500, 30000),
    ],
)
def test_national_rate_grows_with_distance_and_weight(km, grams, cost):
    assert national_cost(km, grams) == cost


def test_pasto_uses_the_shared_location_when_it_is_in_pasto():
    assert quote("Pasto", 500, 1.2136, -77.2811).cost == 5000
    far = quote("Pasto", 500, **FAR_NORTH_OF_PASTO)
    assert far.exact_location and 5000 < far.cost <= 10000
    # Ordering from Bogotá for someone in Pasto: that location says nothing about the delivery.
    elsewhere = quote("Pasto", 500, 4.65, -74.1)
    assert elsewhere == quote("Pasto", 500)
    assert not elsewhere.exact_location and elsewhere.cost == 6500


def test_bands_must_cover_every_distance():
    with pytest.raises(ValueError):
        Settings(SHIPPING_NATIONAL_BANDS="100:10000")


async def test_quote_endpoint_uses_the_weight_of_the_cart(client, respx_mock):
    token = await create_cart_with_item(client, respx_mock, quantity=6)  # 6 x 500 g
    resp = await client.post("/shipping/quote", json={"cart_token": token, "customer_city": "Pasto"})
    assert resp.status_code == 200
    assert resp.json() == {
        "city": "Pasto, Nariño",
        "zone": "pasto",
        "distance_km": 4,
        "weight_g": 3000,
        "cost": 7000,
        "exact_location": False,
    }


async def test_quote_errors(client):
    missing = await client.post("/shipping/quote", json={"cart_token": "x", "customer_city": "Pasto"})
    assert missing.status_code == 404
    half = await client.post("/shipping/quote", json={"cart_token": "x", "customer_city": "Pasto", "latitude": 1.2})
    assert half.status_code == 422


async def test_a_product_without_weight_still_gets_a_quote(client, respx_mock):
    token = await create_cart_with_item(client, respx_mock, quantity=2)
    product = make_product()
    del product["weight_g"]
    mock_by_refs(respx_mock, [product])
    resp = await client.post("/shipping/quote", json={"cart_token": token, "customer_city": "Pasto"})
    assert resp.json()["weight_g"] == 600


async def test_checkout_adds_the_quoted_delivery_to_the_total(client, respx_mock):
    token = await create_cart_with_item(client, respx_mock, quantity=2, price=45000)
    where = {"customer_city": "Pasto, Nariño", **FAR_NORTH_OF_PASTO}
    quoted = (await client.post("/shipping/quote", json={"cart_token": token, **where})).json()
    body = (await checkout_order(client, respx_mock, token, **where)).json()
    order = body["order"]
    assert order["shipping_cost"] == quoted["cost"]
    assert order["total"] == order["subtotal"] + quoted["cost"] == 90000 + quoted["cost"]
    assert order["shipping_zone"] == "pasto"
    assert order["weight_g"] == 1000
    assert f"Domicilio: ${quoted['cost']:,}".replace(",", ".") in unquote(body["whatsapp_url"])

    tracked = (await client.get(f"/orders/track/{order['tracking_code']}")).json()
    assert tracked["shipping_cost"] == quoted["cost"]
    assert "latitude" not in tracked


async def test_unknown_city_is_accepted_with_delivery_to_confirm(client, respx_mock):
    token = await create_cart_with_item(client, respx_mock, price=45000)
    body = (await checkout_order(client, respx_mock, token, customer_city="Narnia")).json()
    assert body["order"]["shipping_cost"] is None
    assert body["order"]["shipping_zone"] == "por_confirmar"
    assert body["order"]["total"] == 45000
    assert "Domicilio: por confirmar" in unquote(body["whatsapp_url"])


async def test_revenue_does_not_count_the_delivery(client, respx_mock):
    token = await create_cart_with_item(client, respx_mock, price=45000)
    order = (await checkout_order(client, respx_mock, token)).json()["order"]
    await client.patch(f"/orders/{order['id']}/status", json={"status": "confirmed"}, headers=INTERNAL_HEADERS)
    metrics = (await client.get("/metrics", headers=INTERNAL_HEADERS)).json()
    assert metrics["revenue"] == 45000
    assert sum(day["revenue"] for day in metrics["daily"]) == 45000


async def test_cities_list(client):
    items = (await client.get("/shipping/cities")).json()["items"]
    assert "Pasto, Nariño" in items and len(items) == 1122
