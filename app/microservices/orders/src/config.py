from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def _parse_bands(value: str) -> list[tuple[float, int]]:
    pairs = (band.split(":") for band in value.split(","))
    return sorted((float("inf") if km.strip() == "*" else float(km), int(cost)) for km, cost in pairs)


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

    # Home delivery (pesos). Distances start here: Plaza de Nariño, in the center of Pasto.
    STORE_LATITUDE: float = 1.2136
    STORE_LONGITUDE: float = -77.2811
    # Inside Pasto: the minimum, plus distance and weight, never above the maximum.
    SHIPPING_LOCAL_MIN: int = Field(default=5000, ge=0)
    SHIPPING_LOCAL_MAX: int = Field(default=10000, ge=0)
    SHIPPING_LOCAL_INCLUDED_KM: float = 1
    SHIPPING_LOCAL_PER_KM: int = 500
    SHIPPING_LOCAL_INCLUDED_KG: int = 2
    SHIPPING_LOCAL_PER_KG: int = 500
    # Used in Pasto when the customer does not share a location.
    SHIPPING_LOCAL_DEFAULT_KM: float = 4
    # Rest of the country: "up to km:first kilo", and what each extra kilo adds.
    SHIPPING_NATIONAL_BANDS: str = "100:10000,300:14000,700:17000,1200:20000,*:30000"
    SHIPPING_NATIONAL_PER_KG: int = 3000

    @field_validator("SHIPPING_NATIONAL_BANDS")
    @classmethod
    def bands_must_cover_every_distance(cls, value: str) -> str:
        if _parse_bands(value)[-1][0] != float("inf"):
            raise ValueError('la última banda debe ser "*:precio"')
        return value

    @property
    def shipping_national_bands(self) -> list[tuple[float, int]]:
        return _parse_bands(self.SHIPPING_NATIONAL_BANDS)

    @property
    def coupon_excluded_refs(self) -> set[str]:
        return {ref.strip() for ref in self.COUPON_EXCLUDED_REFS.split(",") if ref.strip()}

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
