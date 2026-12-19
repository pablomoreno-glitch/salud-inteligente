from sqlalchemy import inspect, select, text, update
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy.orm import declarative_base
from sqlalchemy.pool import StaticPool

from src.config import settings

_is_sqlite = settings.DATABASE_URL.startswith("sqlite")
_engine_kwargs = {"connect_args": {"check_same_thread": False}, "poolclass": StaticPool} if _is_sqlite else {}

engine = create_async_engine(settings.DATABASE_URL, echo=False, **_engine_kwargs)
AsyncSessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
Base = declarative_base()


# Columns added after the first release. create_all only creates missing tables, so an
# existing database gets these with ALTER TABLE on startup.
ADDED_COLUMNS = {
    "orders": {
        "customer_address": "VARCHAR",
        "customer_neighborhood": "VARCHAR",
        "customer_id": "INTEGER",
        "subtotal": "INTEGER",
        "discount": "INTEGER NOT NULL DEFAULT 0",
        "coupon_code": "VARCHAR",
        "tracking_key": "VARCHAR",
        "latitude": "DOUBLE PRECISION",
        "longitude": "DOUBLE PRECISION",
        "shipping_cost": "INTEGER",
        "shipping_zone": "VARCHAR",
        "distance_km": "DOUBLE PRECISION",
        "weight_g": "INTEGER",
    }
}


def _add_missing_columns(sync_conn) -> None:
    inspector = inspect(sync_conn)
    for table, columns in ADDED_COLUMNS.items():
        existing = {column["name"] for column in inspector.get_columns(table)}
        for name, sql_type in columns.items():
            if name not in existing:
                sync_conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {sql_type}"))


def _add_missing_tracking_keys(sync_conn) -> None:
    """Give a tracking key to the orders placed before they existed."""
    from src.models import Order, new_tracking_key

    orders = Order.__table__
    missing = sync_conn.execute(select(orders.c.id).where(orders.c.tracking_key.is_(None))).scalars().all()
    for order_id in missing:
        sync_conn.execute(update(orders).where(orders.c.id == order_id).values(tracking_key=new_tracking_key()))


async def init_db() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await conn.run_sync(_add_missing_columns)
        await conn.run_sync(_add_missing_tracking_keys)


async def get_db():
    async with AsyncSessionLocal() as session:
        yield session
