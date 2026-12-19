import asyncio

from .conftest import TEST_INTERNAL_TOKEN

INTERNAL = {"X-Internal-Token": TEST_INTERNAL_TOKEN}
VISIT = "a" * 32


async def collect(client, visit_id=VISIT, **body):
    return await client.post("/analytics/collect", json={"visit_id": visit_id, **body})


async def summary(client, days=7):
    response = await client.get(f"/analytics/summary?days={days}", headers=INTERNAL)
    assert response.status_code == 200
    return response.json()


async def test_visit_time_events_and_messages_are_summarized(client):
    response = await collect(
        client, type="pageview", path="/?utm=x", referrer="https://www.google.com/search?q=kefir"
    )
    assert response.status_code == 204
    assert response.content == b""
    await collect(client, type="ping", path="/", seconds=30)
    await collect(client, type="pageview", path="/catalogo/")
    await collect(client, type="ping", path="/catalogo", seconds=15)
    await collect(client, type="event", name="whatsapp_contact", label="/")
    await collect(client, type="event", name="not_allowed")
    await collect(client, "b" * 32, type="pageview", path="/pedido/SI-1042", device="mobile")
    message = await client.post(
        "/contact-messages", json={"name": "Ana", "email": "ana@example.com", "message": "Hola, ¿tienen kéfir?"}
    )
    assert message.status_code == 201

    s = await summary(client)
    assert s["visits"] == 2
    assert s["pageviews"] == 3
    assert s["total_seconds"] == 45
    assert s["avg_visit_seconds"] == 22
    assert s["bounce_rate"] == 0.5
    assert s["devices"] == {"mobile": 1, "desktop": 1}
    assert s["referrers"] == [{"host": "google.com", "visits": 1}]
    assert s["landing_pages"] == [{"path": "/", "visits": 1}, {"path": "/pedido/:codigo", "visits": 1}]
    pages = {p["path"]: p for p in s["top_pages"]}
    assert pages["/"] == {"path": "/", "views": 1, "avg_seconds": 30}
    assert pages["/catalogo"] == {"path": "/catalogo", "views": 1, "avg_seconds": 15}
    assert "/pedido/SI-1042" not in pages
    assert s["events"] == [{"name": "whatsapp_contact", "label": "/", "count": 1}]
    assert s["contact_messages"] == 1
    assert len(s["daily"]) == 7
    assert s["daily"][-1] == {"date": s["daily"][-1]["date"], "visits": 2, "pageviews": 3}


async def test_own_store_is_not_a_referrer(client):
    await collect(client, type="pageview", referrer="https://saludinteligente.lat/catalogo")
    await collect(client, "c" * 32, type="pageview", referrer="https://www.saludinteligente.lat/")
    assert (await summary(client))["referrers"] == []


async def test_pings_are_clamped_and_unknown_visits_ignored(client):
    await collect(client, type="pageview")
    await collect(client, type="ping", seconds=600)
    await collect(client, "z" * 32, type="ping", seconds=30)
    s = await summary(client)
    assert s["visits"] == 1 and s["total_seconds"] == 60


async def test_repeated_first_pageviews_share_one_visit(client):
    await asyncio.gather(*(collect(client, type="pageview") for _ in range(4)))
    s = await summary(client)
    assert s["visits"] == 1 and s["pageviews"] == 4 and s["bounce_rate"] == 0


async def test_collect_rejects_malformed_input(client):
    assert (await collect(client, "short", type="pageview")).status_code == 422
    assert (await collect(client, "x" * 20 + "<>", type="pageview")).status_code == 422
    assert (await collect(client, type="other")).status_code == 422
    assert (await collect(client, type="ping", seconds=-1)).status_code == 422


async def test_summary_requires_internal_token_and_validates_days(client):
    assert (await client.get("/analytics/summary")).status_code == 401
    bad = await client.get("/analytics/summary?days=0", headers=INTERNAL)
    assert bad.status_code == 422
    empty = await summary(client, 90)
    assert empty["visits"] == 0 and empty["avg_visit_seconds"] == 0 and len(empty["daily"]) == 90
