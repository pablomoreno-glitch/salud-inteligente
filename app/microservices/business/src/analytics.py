"""First-party, anonymous visit analytics: views, time on site and what visitors look for.

The storefront posts to `/analytics/collect` through the gateway; the admin panel reads
`/analytics/summary` (internal token only). Nothing that identifies a visitor is stored.
"""

import re
from datetime import date, datetime, time, timedelta, timezone
from typing import Literal
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, insert, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from .config import settings
from .database import get_db
from .models import AnalyticsEvent, ContactMessage, PageView, Visit
from .security import require_internal

router = APIRouter(prefix="/analytics", tags=["analytics"])

# The page pings every 15 s while visible; anything larger is clamped.
MAX_PING_SECONDS = 60
EVENT_NAMES = frozenset(
    {
        "whatsapp_contact",
        "phone_contact",
        "email_contact",
        "social_link",
        "cart_add",
        "advisor_open",
    }
)


def clean_path(path: str | None) -> str:
    path = (path or "/").split("?")[0].split("#")[0][:200] or "/"
    if not path.startswith("/"):
        path = f"/{path}"
    if len(path) > 1:
        path = path.rstrip("/") or "/"
    # An order code would make every order its own "page" and points at one customer.
    return re.sub(r"^/pedido/[^/]+", "/pedido/:codigo", path)


def referrer_host(referrer: str | None) -> str | None:
    if not referrer:
        return None
    try:
        host = urlsplit(referrer).hostname
    except ValueError:
        return None
    if not host or host in settings.own_hosts:
        return None
    return host.removeprefix("www.")[:120]


def _aware(value: datetime) -> datetime:
    # SQLite (tests) drops the zone; every value is written in UTC.
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


async def pageview(db: AsyncSession, visit_id: str, path: str, referrer: str | None, device: str) -> None:
    path = clean_path(path)
    now = datetime.now(timezone.utc)
    # The first requests of one visit can arrive at once, so every write is one atomic
    # statement: the first creates the visit, the others only count on it.
    try:
        async with db.begin_nested():
            await db.execute(
                insert(Visit).values(
                    id=visit_id,
                    started_at=now,
                    last_seen_at=now,
                    landing_path=path,
                    referrer_host=referrer_host(referrer),
                    device=device,
                    page_count=0,
                    duration_s=0,
                )
            )
    except IntegrityError:
        pass  # the visit already exists
    await db.execute(
        update(Visit)
        .where(Visit.id == visit_id)
        .values(page_count=Visit.page_count + 1, last_seen_at=now)
    )
    db.add(PageView(visit_id=visit_id, path=path, at=now, duration_s=0))
    await db.commit()


async def ping(db: AsyncSession, visit_id: str, path: str, seconds: int) -> None:
    seconds = max(0, min(int(seconds), MAX_PING_SECONDS))
    updated = await db.execute(
        update(Visit)
        .where(Visit.id == visit_id)
        .values(duration_s=Visit.duration_s + seconds, last_seen_at=datetime.now(timezone.utc))
    )
    if updated.rowcount == 0:
        await db.rollback()
        return
    latest_view = (
        select(PageView.id)
        .where(PageView.visit_id == visit_id, PageView.path == clean_path(path))
        .order_by(PageView.id.desc())
        .limit(1)
        .scalar_subquery()
    )
    await db.execute(
        update(PageView).where(PageView.id == latest_view).values(duration_s=PageView.duration_s + seconds)
    )
    await db.commit()


async def event(db: AsyncSession, visit_id: str | None, name: str, label: str | None) -> None:
    if name not in EVENT_NAMES:
        return
    if visit_id and await db.get(Visit, visit_id) is None:
        visit_id = None
    label = (label or "").strip()[:80] or None
    db.add(AnalyticsEvent(visit_id=visit_id, name=name, label=label))
    await db.commit()


def _period(days: int) -> tuple[datetime, datetime, list[date], ZoneInfo]:
    tz = ZoneInfo(settings.timezone)
    today = datetime.now(tz).date()
    first = today - timedelta(days=days - 1)
    start = datetime.combine(first, time.min, tzinfo=tz).astimezone(timezone.utc)
    end = datetime.combine(today + timedelta(days=1), time.min, tzinfo=tz).astimezone(timezone.utc)
    return start, end, [first + timedelta(days=i) for i in range(days)], tz


def _ranked(counts: dict[str, int], key: str, limit: int) -> list[dict]:
    rows = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))[:limit]
    return [{key: k, "visits": n} for k, n in rows]


async def summary(db: AsyncSession, days: int) -> dict:
    start, end, day_list, tz = _period(days)

    visits = (
        (await db.execute(select(Visit).where(Visit.started_at >= start, Visit.started_at < end)))
        .scalars()
        .all()
    )
    views = (
        (await db.execute(select(PageView).where(PageView.at >= start, PageView.at < end)))
        .scalars()
        .all()
    )

    daily = {d: {"date": d.isoformat(), "visits": 0, "pageviews": 0} for d in day_list}
    for v in visits:
        d = _aware(v.started_at).astimezone(tz).date()
        if d in daily:
            daily[d]["visits"] += 1
    for pv in views:
        d = _aware(pv.at).astimezone(tz).date()
        if d in daily:
            daily[d]["pageviews"] += 1

    pages: dict[str, dict] = {}
    for pv in views:
        entry = pages.setdefault(pv.path, {"path": pv.path, "views": 0, "seconds": 0})
        entry["views"] += 1
        entry["seconds"] += pv.duration_s
    top_pages = sorted(pages.values(), key=lambda p: (-p["views"], p["path"]))[:12]
    for entry in top_pages:
        entry["avg_seconds"] = round(entry.pop("seconds") / entry["views"])

    landings: dict[str, int] = {}
    referrers: dict[str, int] = {}
    devices = {"mobile": 0, "desktop": 0}
    for v in visits:
        devices[v.device] = devices.get(v.device, 0) + 1
        landings[v.landing_path] = landings.get(v.landing_path, 0) + 1
        if v.referrer_host:
            referrers[v.referrer_host] = referrers.get(v.referrer_host, 0) + 1

    events_rows = (
        await db.execute(
            select(AnalyticsEvent.name, AnalyticsEvent.label, func.count())
            .where(AnalyticsEvent.at >= start, AnalyticsEvent.at < end)
            .group_by(AnalyticsEvent.name, AnalyticsEvent.label)
            .order_by(func.count().desc(), AnalyticsEvent.name)
        )
    ).all()

    messages = (
        await db.scalar(
            select(func.count())
            .select_from(ContactMessage)
            .where(ContactMessage.created_at >= start, ContactMessage.created_at < end)
        )
    ) or 0

    total_duration = sum(v.duration_s for v in visits)
    bounces = sum(1 for v in visits if v.page_count <= 1)

    return {
        "days": days,
        "visits": len(visits),
        "pageviews": len(views),
        "avg_visit_seconds": round(total_duration / len(visits)) if visits else 0,
        "total_seconds": total_duration,
        "bounce_rate": round(bounces / len(visits), 3) if visits else 0,
        "daily": list(daily.values()),
        "top_pages": top_pages,
        "landing_pages": _ranked(landings, "path", 8),
        "devices": devices,
        "referrers": _ranked(referrers, "host", 8),
        "events": [{"name": n, "label": label, "count": c} for n, label, c in events_rows],
        "contact_messages": messages,
    }


class CollectIn(BaseModel):
    model_config = ConfigDict(extra="ignore")

    visit_id: str = Field(min_length=16, max_length=40, pattern=r"^[A-Za-z0-9_-]+$")
    type: Literal["pageview", "ping", "event"]
    path: str = Field(default="/", max_length=500)
    referrer: str | None = Field(default=None, max_length=500)
    device: Literal["mobile", "desktop"] = "desktop"
    seconds: int = Field(default=0, ge=0, le=600)
    name: str | None = Field(default=None, max_length=40)
    label: str | None = Field(default=None, max_length=200)


@router.post("/collect", status_code=204, response_class=Response)
async def collect(body: CollectIn, db: AsyncSession = Depends(get_db)) -> Response:
    """Fire and forget from the storefront (also through navigator.sendBeacon); the gateway
    rate-limits it. Unknown events and pings for unknown visits are dropped silently."""
    if body.type == "pageview":
        await pageview(db, body.visit_id, body.path, body.referrer, body.device)
    elif body.type == "ping":
        await ping(db, body.visit_id, body.path, body.seconds)
    elif body.name:
        await event(db, body.visit_id, body.name, body.label)
    return Response(status_code=204)


@router.get("/summary", dependencies=[Depends(require_internal)])
async def get_summary(days: int = Query(30, ge=1, le=366), db: AsyncSession = Depends(get_db)) -> dict:
    """Anonymous visits for the last `days` calendar days in the store's time zone."""
    return await summary(db, days)
