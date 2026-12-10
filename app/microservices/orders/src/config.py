from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration for the orders service, sourced from the environment."""

    DATABASE_URL: str = "postgresql+asyncpg://salud:salud@postgres:5432/salud_orders"
    INTERNAL_TOKEN: str = "local-internal-token"
    CATALOG_URL: str = "http://catalog:9202"
    INVENTORY_URL: str = "http://inventory:9203"
    BUSINESS_URL: str = "http://business:9201"
    NOTIFICATIONS_URL: str = "http://notifications:9206"

    # Welcome coupon emailed to every customer who creates an account. Refs in COUPON_EXCLUDED_REFS
    # (comma-separated) never get a discount: their margin is too thin to pay for one.
    COUPON_PERCENT: int = Field(default=5, ge=1, le=90)
    COUPON_VALID_DAYS: int = Field(default=30, ge=1)
    COUPON_EXCLUDED_REFS: str = "PP-001"

    @property
    def coupon_excluded_refs(self) -> set[str]:
        return {ref.strip() for ref in self.COUPON_EXCLUDED_REFS.split(",") if ref.strip()}

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
