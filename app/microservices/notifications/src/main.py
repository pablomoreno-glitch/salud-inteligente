from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .config import settings
from .database import get_db, init_db
from .emails import coupon_email, send_email
from .errors import install_error_handlers
from .models import Notification
from .schemas import CouponIssuedEvent, NotificationOut, OrderCreatedEvent
from .security import require_internal
from .sms import order_created_body, send_sms


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    yield


app = FastAPI(title="Salud Inteligente - notifications", lifespan=lifespan)
install_error_handlers(app)


@app.get("/health")
async def health():
    return {"status": "ok", "service": "notifications"}


@app.post("/events/order-created", response_model=list[NotificationOut], status_code=201,
          dependencies=[Depends(require_internal)])
async def order_created(event: OrderCreatedEvent, db: AsyncSession = Depends(get_db)):
    """Text every order phone about a new order and record one outcome per recipient."""
    body = order_created_body(event)
    notifications = []
    for recipient in settings.order_sms_recipients:
        result = await send_sms(recipient, body)
        notifications.append(
            Notification(
                channel="sms",
                event="order_created",
                recipient=recipient,
                body=body,
                order_code=event.order_code,
                status=result.status,
                provider_id=result.provider_id,
                error=result.error,
            )
        )
    db.add_all(notifications)
    await db.commit()
    for notification in notifications:
        await db.refresh(notification)
    return notifications


@app.post("/orders/{order_code}/resend", response_model=list[NotificationOut],
          dependencies=[Depends(require_internal)])
async def resend_order_sms(order_code: str, db: AsyncSession = Depends(get_db)):
    """Send an order's SMS again to the current phones that have not received it."""
    stmt = select(Notification).where(Notification.order_code == order_code, Notification.channel == "sms")
    previous = (await db.execute(stmt.order_by(Notification.id.desc()))).scalars().all()
    if not previous:
        raise HTTPException(status_code=404, detail="No hay SMS registrados para este pedido")
    reached = {n.recipient for n in previous if n.status == "sent"}
    body = previous[0].body
    for recipient in settings.order_sms_recipients:
        if recipient in reached:
            continue
        result = await send_sms(recipient, body)
        db.add(
            Notification(
                channel="sms",
                event="order_created",
                recipient=recipient,
                body=body,
                order_code=order_code,
                status=result.status,
                provider_id=result.provider_id,
                error=result.error,
            )
        )
    await db.commit()
    return (await db.execute(stmt.order_by(Notification.id.desc()))).scalars().all()


@app.post("/events/coupon-issued", response_model=NotificationOut, status_code=201,
          dependencies=[Depends(require_internal)])
async def coupon_issued(event: CouponIssuedEvent, db: AsyncSession = Depends(get_db)):
    """Email a welcome coupon. The code itself is not stored in the log."""
    result = await send_email(coupon_email(event))
    notification = Notification(
        channel="email",
        event="coupon_issued",
        recipient=event.email,
        body=f"Cupón de {event.percent}%",
        status=result.status,
        error=result.error,
    )
    db.add(notification)
    await db.commit()
    await db.refresh(notification)
    return notification


@app.get("/notifications", dependencies=[Depends(require_internal)])
async def list_notifications(
    channel: str | None = Query(None, pattern="^(sms|email)$"),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Notification)
    if channel:
        stmt = stmt.where(Notification.channel == channel)
    total = (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one()
    rows = (
        await db.execute(stmt.order_by(Notification.id.desc()).offset(offset).limit(limit))
    ).scalars().all()
    return {"items": [NotificationOut.model_validate(r).model_dump(mode="json") for r in rows], "total": total}


@app.get("/status", dependencies=[Depends(require_internal)])
async def status():
    return {
        "sms_configured": settings.sms_configured,
        "sms_missing": settings.sms_missing,
        "order_sms_to": settings.order_sms_recipients,
        "email_configured": settings.email_configured,
    }
