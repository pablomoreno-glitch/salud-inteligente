from sqlalchemy import inspect, text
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
    }
}


def _add_missing_columns(sync_conn) -> None:
    inspector = inspect(sync_conn)
    for table, columns in ADDED_COLUMNS.items():
        existing = {column["name"] for column in inspector.get_columns(table)}
        for name, sql_type in columns.items():
            if name not in existing:
                sync_conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {sql_type}"))


async def init_db() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await conn.run_sync(_add_missing_columns)


async def get_db():
    async with AsyncSessionLocal() as session:
        yield session
