from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from .config import settings


class Base(DeclarativeBase):
    pass


engine = create_async_engine(settings.database_url, future=True, pool_pre_ping=True)
AsyncSessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


async def init_db() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        # The column was sized for phone numbers before emails existed. SQLite has no limit.
        if conn.dialect.name == "postgresql":
            await conn.execute(text("ALTER TABLE notifications ALTER COLUMN recipient TYPE VARCHAR(254)"))


async def get_db() -> AsyncSession:
    async with AsyncSessionLocal() as session:
        yield session
