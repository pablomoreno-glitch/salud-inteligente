import pytest

from src.weights import estimate_grams

from .conftest import SEED, TEST_INTERNAL_TOKEN


@pytest.mark.parametrize(
    ("presentation", "category", "grams"),
    [
        ("600 ml", "jarabes", 720),
        ("1 L", "bebidas", 1160),
        ("800 g", "polvos", 940),
        ("10lb (4536g)", "deportivos", 5060),
        ("100 softgels 1000mg", "capsulas", 230),
        ("1000mg 100 softgels", "capsulas", 230),
        ("60 gomitas 150g", "gomas", 230),
        ("x15 und 30ml", "bebidas", 560),
        ("Caja 25 sobres de 5 g", "capsulas", 200),
        ("360g (24 sobres x 15g)", "polvos", 460),
        ("Caja x 10 sobres (55,5 g)", "polvos", 130),
        ("2 frascos", "combos", 500),
        ("Frasco líquido", "jarabes", 650),
        (None, "capsulas", 250),
    ],
)
def test_weight_is_read_from_the_presentation(presentation, category, grams):
    assert estimate_grams("Producto", presentation, category) == grams


def test_every_catalog_product_gets_a_believable_weight():
    for product in SEED["products"]:
        grams = estimate_grams(product["name"], product.get("presentation"), product["category"])
        assert 50 <= grams <= 6000, (product["ref"], grams)


async def test_a_measured_weight_replaces_the_estimate(client):
    url = "/products/naturpro-valeriana-pasiflora-600-ml"
    assert (await client.get(url)).json()["weight_g"] == 720
    patch = await client.patch(
        "/products/NP-007", json={"weight_g": 800}, headers={"X-Internal-Token": TEST_INTERNAL_TOKEN}
    )
    assert patch.json()["weight_g"] == 800
    assert (await client.get(url)).json()["weight_g"] == 800
