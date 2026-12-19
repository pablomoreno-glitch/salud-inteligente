"""Customer accounts and the welcome coupon that comes with each one."""

import hashlib
import re
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import delete, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from src.clients import send_coupon_email
from src.config import settings
from src.database import get_db
from src.models import Coupon, Customer, CustomerSession, Order
from src.passwords import UNKNOWN_USER_HASH, hash_password, verify_password
from src.schemas import CustomerLogin, CustomerRegistration
from src.security import require_internal

router = APIRouter()

# No 0/O or 1/I: people type the code from an email.
CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
RESEND_WAIT = timedelta(minutes=10)
SESSION_LENGTH = timedelta(days=30)
LOCKOUT = timedelta(minutes=15)
MAX_FAILED_LOGINS = 5
PASSWORD_MIN, PASSWORD_MAX = 10, 72
COMMON_PASSWORDS = {
    "1234567890", "12345678910", "0123456789", "123456789a", "a123456789", "contraseña", "contrasena",
    "contraseña1", "password123", "password1234", "qwertyuiop", "abcdefghij", "colombia123", "colombia2025",
    "colombia2026", "iloveyou123", "teamo123456", "saludinteligente",
}
EMAIL_FAILED = "No pudimos enviar el correo ahora. Intenta de nuevo más tarde o escríbenos por WhatsApp."


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def new_code() -> str:
    return "SALUD-" + "".join(secrets.choice(CODE_ALPHABET) for _ in range(8))


def mobile(raw: str) -> str | None:
    """A Colombian mobile as ten digits, with or without the 57 prefix."""
    digits = re.sub(r"\D", "", raw)
    if len(digits) == 12 and digits.startswith("57"):
        digits = digits[2:]
    return digits if re.fullmatch(r"3\d{9}", digits) else None


def check_password(password: str, name: str, email: str, phone: str) -> None:
    if len(password) < PASSWORD_MIN:
        raise HTTPException(422, f"La contraseña debe tener al menos {PASSWORD_MIN} caracteres.")
    if len(password) > PASSWORD_MAX:
        raise HTTPException(422, "La contraseña es demasiado larga.")
    lowered = password.lower()
    if lowered in COMMON_PASSWORDS or len(set(password)) < 4:
        raise HTTPException(422, "Esa contraseña es muy común. Elige otra.")
    personal = [phone, email.split("@")[0], *name.lower().split()]
    if any(len(value) >= 4 and value in lowered for value in personal):
        raise HTTPException(422, "La contraseña no puede contener tu nombre, correo o celular.")


def discount_for(coupon: Coupon, items: list[dict]) -> int:
    """Pesos off, rounded down to hundreds. Excluded refs and unpriced lines get no discount."""
    eligible = sum(
        item["line_total"]
        for item in items
        if item["line_total"] is not None and item["ref"] not in settings.coupon_excluded_refs
    )
    return eligible * coupon.percent // 100 // 100 * 100


async def coupon_state(db: AsyncSession, customer: Customer) -> str:
    """active | used | expired | not_first (the customer already bought something)."""
    if customer.coupon.order_code is not None:
        return "used"
    if customer.coupon.expires_at < _now():
        return "expired"
    purchase = (
        select(Order.id)
        .where(
            or_(Order.customer_id == customer.id, Order.customer_phone.endswith(customer.phone)),
            Order.status != "cancelled",
        )
        .limit(1)
    )
    return "not_first" if (await db.execute(purchase)).first() else "active"


async def coupon_for(db: AsyncSession, customer: Customer | None, items: list[dict]) -> tuple[Coupon | None, int]:
    """The account's coupon and what it takes off these lines. It applies by itself; guests get none."""
    if customer is None or await coupon_state(db, customer) != "active":
        return None, 0
    discount = discount_for(customer.coupon, items)
    return (customer.coupon, discount) if discount else (None, 0)


async def redeem(db: AsyncSession, code: str, order_code: str) -> bool:
    """Claim the coupon for an order. False if another checkout claimed it first."""
    result = await db.execute(
        update(Coupon).where(Coupon.code == code, Coupon.order_code.is_(None)).values(order_code=order_code)
    )
    return result.rowcount == 1


async def give_back(db: AsyncSession, order_code: str) -> None:
    """A cancelled order returns its coupon."""
    await db.execute(update(Coupon).where(Coupon.order_code == order_code).values(order_code=None))


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


async def current_customer(
    token: str | None = Header(default=None, alias="X-Customer-Token"), db: AsyncSession = Depends(get_db)
) -> Customer | None:
    """The signed-in customer, or None for a guest or an expired session."""
    if not token:
        return None
    session = await db.get(CustomerSession, _hash_token(token))
    if session is None or session.expires_at < _now():
        return None
    return await db.get(Customer, session.customer_id)


async def require_customer(customer: Customer | None = Depends(current_customer)) -> Customer:
    if customer is None:
        raise HTTPException(401, "Inicia sesión para continuar.")
    return customer


async def serialize_account(db: AsyncSession, customer: Customer) -> dict:
    return {
        "name": customer.name,
        "email": customer.email,
        "phone": customer.phone,
        "coupon": {
            "code": customer.coupon.code,
            "percent": customer.coupon.percent,
            "status": await coupon_state(db, customer),
            "expires_on": customer.coupon.expires_at.date().isoformat(),
            "email_sent": customer.email_sent_at is not None,
        },
    }


async def start_session(db: AsyncSession, customer: Customer) -> dict:
    token = secrets.token_urlsafe(32)
    await db.execute(delete(CustomerSession).where(CustomerSession.expires_at < _now()))
    db.add(CustomerSession(token_hash=_hash_token(token), customer_id=customer.id, expires_at=_now() + SESSION_LENGTH))
    await db.commit()
    return {"token": token, "customer": await serialize_account(db, customer)}


async def email_coupon(db: AsyncSession, customer: Customer) -> bool:
    coupon = customer.coupon
    sent = await send_coupon_email(
        customer.name, customer.email, coupon.code, coupon.percent, coupon.expires_at.date().isoformat()
    )
    if sent:
        customer.email_sent_at = _now()
        await db.commit()
    return sent


@router.post("/customers/register", status_code=201)
async def register(payload: CustomerRegistration, db: AsyncSession = Depends(get_db)):
    """Create an account, email its coupon and sign in."""
    name = " ".join(payload.name.split())
    email = payload.email.lower()
    phone = mobile(payload.phone)
    if not (2 <= len(name) <= 80):
        raise HTTPException(422, "El nombre debe tener entre 2 y 80 caracteres.")
    if phone is None:
        raise HTTPException(422, "El celular debe tener 10 dígitos y empezar por 3.")
    check_password(payload.password, name, email, phone)
    if not payload.consent:
        raise HTTPException(422, "Debes autorizar el uso de tus datos para crear la cuenta.")

    customer = Customer(
        name=name,
        email=email,
        phone=phone,
        password_hash=await hash_password(payload.password),
        coupon=Coupon(
            code=new_code(),
            percent=settings.COUPON_PERCENT,
            expires_at=_now() + timedelta(days=settings.COUPON_VALID_DAYS),
        ),
    )
    db.add(customer)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(409, "Ya existe una cuenta con ese correo o celular. Inicia sesión.")

    # A mail problem must not lose the account: it can ask for the coupon again later.
    await email_coupon(db, customer)
    return await start_session(db, customer)


@router.post("/customers/login")
async def login(payload: CustomerLogin, db: AsyncSession = Depends(get_db)):
    identifier = payload.identifier.strip().lower()
    by = Customer.email == identifier if "@" in identifier else Customer.phone == (mobile(identifier) or "")
    customer = (await db.execute(select(Customer).where(by))).scalar_one_or_none()
    locked = customer is not None and customer.locked_until is not None and customer.locked_until > _now()
    stored = UNKNOWN_USER_HASH if customer is None or locked else customer.password_hash
    correct = await verify_password(payload.password[: PASSWORD_MAX + 1], stored)
    if locked:
        raise HTTPException(423, "Demasiados intentos fallidos. Intenta de nuevo en 15 minutos.")
    if customer is None or not correct:
        if customer is not None:
            customer.failed_logins += 1
            if customer.failed_logins >= MAX_FAILED_LOGINS:
                customer.locked_until, customer.failed_logins = _now() + LOCKOUT, 0
            await db.commit()
        raise HTTPException(401, "El correo, el celular o la contraseña no son correctos.")
    customer.failed_logins, customer.locked_until = 0, None
    return await start_session(db, customer)


@router.post("/customers/logout", status_code=204)
async def logout(
    token: str | None = Header(default=None, alias="X-Customer-Token"), db: AsyncSession = Depends(get_db)
) -> None:
    if token:
        await db.execute(delete(CustomerSession).where(CustomerSession.token_hash == _hash_token(token)))
        await db.commit()


@router.get("/customers/me")
async def me(customer: Customer = Depends(require_customer), db: AsyncSession = Depends(get_db)):
    return await serialize_account(db, customer)


@router.post("/customers/coupon")
async def resend_coupon(customer: Customer = Depends(require_customer), db: AsyncSession = Depends(get_db)):
    """Email the account's coupon again."""
    if await coupon_state(db, customer) != "active":
        raise HTTPException(422, "Tu cupón ya no está disponible.")
    if customer.email_sent_at is not None and customer.email_sent_at > _now() - RESEND_WAIT:
        raise HTTPException(429, "Ya te lo enviamos. Revisa tu correo y el spam, o intenta en 10 minutos.")
    if not await email_coupon(db, customer):
        raise HTTPException(503, EMAIL_FAILED)
    return await serialize_account(db, customer)


@router.get("/customers", dependencies=[Depends(require_internal)])
async def list_customers(db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(Customer).order_by(Customer.id.desc()).limit(500))).scalars().all()
    return {
        "items": [
            {
                "id": c.id,
                "name": c.name,
                "email": c.email,
                "phone": c.phone,
                "created_at": c.created_at.isoformat() + "Z",
                "email_sent": c.email_sent_at is not None,
                "coupon_used_in": c.coupon.order_code if c.coupon else None,
            }
            for c in rows
        ],
        "total": len(rows),
    }
