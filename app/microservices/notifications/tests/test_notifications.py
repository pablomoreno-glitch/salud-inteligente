import httpx
import respx

from .conftest import AUTH, TWILIO_ENV

TWILIO_URL = "https://api.twilio.com/2010-04-01/Accounts/ACtest/Messages.json"

EVENT = {
    "order_code": "SI-000007",
    "customer_name": "Ana Pérez",
    "customer_phone": "3001234567",
    "customer_city": "Pasto",
    "items": [{"name": "Silimarina 300 mg", "quantity": 2}, {"name": "Combo 1", "quantity": 1}],
    "total": 100000,
    "has_unpriced": True,
}


async def test_health(make_client):
    async with make_client() as client:
        response = await client.get("/health")
    assert response.json() == {"status": "ok", "service": "notifications"}


async def test_internal_endpoints_require_the_token(make_client):
    async with make_client() as client:
        assert (await client.post("/events/order-created", json=EVENT)).status_code == 401
        assert (await client.get("/notifications")).status_code == 401


@respx.mock
async def test_new_order_texts_every_order_phone(make_client):
    route = respx.post(TWILIO_URL).mock(return_value=httpx.Response(201, json={"sid": "SM123"}))

    async with make_client(**TWILIO_ENV) as client:
        response = await client.post("/events/order-created", json=EVENT, headers=AUTH)

    assert response.status_code == 201
    sent = response.json()
    assert [n["recipient"] for n in sent] == ["+573043486001", "+573245710972"]
    assert all(n["status"] == "sent" and n["provider_id"] == "SM123" for n in sent)

    forms = [dict(httpx.QueryParams(call.request.content.decode())) for call in route.calls]
    assert [form["To"] for form in forms] == ["+573043486001", "+573245710972"]
    form = forms[0]
    assert form["From"] == "+15005550006"
    assert "SI-000007" in form["Body"]
    assert "Ana Pérez (Pasto)" in form["Body"]
    assert "$100.000 + a consultar" in form["Body"]
    assert "2x Silimarina 300 mg" in form["Body"]


@respx.mock
async def test_order_phones_come_from_a_comma_separated_list(make_client):
    route = respx.post(TWILIO_URL).mock(return_value=httpx.Response(201, json={"sid": "SM1"}))

    async with make_client(**TWILIO_ENV, ORDER_SMS_TO=" +573001112233 , ,+573001112233,+573004445566") as client:
        response = await client.post("/events/order-created", json=EVENT, headers=AUTH)
        status = (await client.get("/status", headers=AUTH)).json()

    assert [n["recipient"] for n in response.json()] == ["+573001112233", "+573004445566"]
    assert route.call_count == 2
    assert status["order_sms_to"] == ["+573001112233", "+573004445566"]


@respx.mock
async def test_one_failed_phone_does_not_stop_the_others(make_client):
    respx.post(TWILIO_URL).mock(
        side_effect=[
            httpx.Response(400, json={"code": 21608, "message": "Unverified number"}),
            httpx.Response(201, json={"sid": "SM2"}),
        ]
    )

    async with make_client(**TWILIO_ENV) as client:
        response = await client.post("/events/order-created", json=EVENT, headers=AUTH)

    assert [n["status"] for n in response.json()] == ["failed", "sent"]


async def test_without_twilio_the_message_is_recorded_as_skipped(make_client):
    async with make_client() as client:
        response = await client.post("/events/order-created", json=EVENT, headers=AUTH)
        listing = await client.get("/notifications", headers=AUTH)

    assert response.status_code == 201
    assert {n["status"] for n in response.json()} == {"skipped"}
    assert listing.json()["total"] == 2


@respx.mock
async def test_twilio_error_is_recorded_without_failing(make_client):
    respx.post(TWILIO_URL).mock(
        return_value=httpx.Response(400, json={"code": 21211, "message": "Invalid 'To' Phone Number"})
    )

    async with make_client(**TWILIO_ENV) as client:
        response = await client.post("/events/order-created", json=EVENT, headers=AUTH)

    assert response.status_code == 201
    for notification in response.json():
        assert notification["status"] == "failed"
        assert "21211" in notification["error"]
        assert "secret" not in notification["error"]


async def test_long_orders_are_trimmed_to_two_sms_segments(make_client):
    many = {**EVENT, "items": [{"name": f"Producto de nombre largo {i}", "quantity": 1} for i in range(30)]}
    async with make_client() as client:
        response = await client.post("/events/order-created", json=many, headers=AUTH)
    body = response.json()[0]["body"]
    assert len(body) <= 300
    assert body.endswith("...")


async def test_status_reports_configuration(make_client):
    async with make_client(**TWILIO_ENV) as client:
        status = (await client.get("/status", headers=AUTH)).json()
    assert status == {
        "sms_configured": True,
        "sms_missing": [],
        "order_sms_to": ["+573043486001", "+573245710972"],
        "email_configured": False,
    }


async def test_status_names_the_missing_twilio_variables(make_client):
    async with make_client(TWILIO_ACCOUNT_SID="ACtest") as client:
        status = (await client.get("/status", headers=AUTH)).json()
    assert status["sms_configured"] is False
    assert status["sms_missing"] == ["TWILIO_AUTH_TOKEN", "TWILIO_FROM_NUMBER"]


@respx.mock
async def test_resend_only_texts_the_phones_that_missed_it(make_client):
    route = respx.post(TWILIO_URL).mock(
        side_effect=[
            httpx.Response(400, json={"code": 21608, "message": "Unverified number"}),
            httpx.Response(201, json={"sid": "SM2"}),
            httpx.Response(201, json={"sid": "SM3"}),
        ]
    )
    async with make_client(**TWILIO_ENV) as client:
        await client.post("/events/order-created", json=EVENT, headers=AUTH)
        response = await client.post("/orders/SI-000007/resend", headers=AUTH)
        again = await client.post("/orders/SI-000007/resend", headers=AUTH)
        unknown = await client.post("/orders/SI-999999/resend", headers=AUTH)
    assert response.status_code == again.status_code == 200
    assert route.call_count == 3
    assert "573043486001" in route.calls.last.request.content.decode()
    assert unknown.status_code == 404


async def test_sms_includes_the_delivery_address(make_client):
    async with make_client() as client:
        response = await client.post(
            "/events/order-created", json={**EVENT, "customer_address": "Calle 18 # 25-40"}, headers=AUTH
        )
    assert "Entrega: Calle 18 # 25-40" in response.json()[0]["body"]


COUPON = {"name": "Ana\nPérez", "email": "ana@example.com", "code": "SALUD-ABCD2345", "percent": 10, "expires_on": "2027-01-09"}
SMTP_ENV = {"SMTP_HOST": "smtp.test", "SMTP_USERNAME": "u", "SMTP_PASSWORD": "p", "EMAIL_FROM": "tienda@example.com"}


async def test_coupon_email_without_smtp_is_skipped(make_client):
    async with make_client() as client:
        response = await client.post("/events/coupon-issued", json=COUPON, headers=AUTH)
    assert response.json()["status"] == "skipped"


async def test_coupon_email_is_sent_and_the_code_is_not_logged(make_client, monkeypatch):
    sent = []

    class FakeSMTP:
        def __init__(self, host, port, timeout):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            pass

        def starttls(self, context):
            sent.append("tls")

        def login(self, user, password):
            sent.append("login")

        def send_message(self, message):
            sent.append(message)

    monkeypatch.setattr("smtplib.SMTP", FakeSMTP)
    async with make_client(**SMTP_ENV) as client:
        response = await client.post("/events/coupon-issued", json=COUPON, headers=AUTH)
        sms_only = (await client.get("/notifications?channel=sms", headers=AUTH)).json()
    assert response.json()["status"] == "sent"
    assert "SALUD-ABCD2345" not in response.text
    assert sms_only["total"] == 0
    assert sent[:2] == ["tls", "login"]
    assert sent[2]["To"] == "ana@example.com"
    assert "SALUD-ABCD2345" in sent[2].get_body(("plain",)).get_content()


async def test_smtp_errors_are_recorded(make_client, monkeypatch):
    def refuse(*args, **kwargs):
        raise OSError("down")

    monkeypatch.setattr("smtplib.SMTP", refuse)
    async with make_client(**SMTP_ENV) as client:
        response = await client.post("/events/coupon-issued", json=COUPON, headers=AUTH)
    assert response.json()["status"] == "failed"
