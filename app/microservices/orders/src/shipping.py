"""Home delivery: how far and how heavy an order is, and what delivering it costs.

Pasto has a low local rate. Anywhere else in Colombia pays by distance band and weight.
Every rate comes from the settings, so it can change without touching the code.
"""

import json
import math
import re
import unicodedata
from dataclasses import asdict, dataclass
from functools import lru_cache
from pathlib import Path

from src.config import settings

PASTO_CODE = "52001"
DEFAULT_ITEM_GRAMS = 300
# Streets and roads are longer than the straight line between two points.
ROAD_FACTOR = 1.3
# A location further than this from the store is not inside Pasto (its rural districts included).
LOCAL_RADIUS_KM = 30

ZONE_LOCAL = "pasto"
ZONE_NATIONAL = "nacional"
ZONE_UNKNOWN = "por_confirmar"

# Other ways people write a municipality.
ALIASES = {
    "bogota dc": "11001",
    "bogota d c": "11001",
    "santafe de bogota": "11001",
    "cartagena de indias": "13001",
    "san juan de pasto": PASTO_CODE,
    "san jose de cucuta": "54001",
    "santiago de cali": "76001",
    "san andres de tumaco": "52835",
}


@dataclass(frozen=True)
class City:
    code: str
    name: str
    department: str
    latitude: float
    longitude: float

    @property
    def label(self) -> str:
        return f"{self.name}, {self.department}"


@dataclass(frozen=True)
class Quote:
    """cost is None when the city is not recognized: the business confirms it."""

    city: str | None
    zone: str
    distance_km: float | None
    weight_g: int
    cost: int | None
    # True when the customer shared a location; otherwise Pasto uses an average distance.
    exact_location: bool = False

    def as_dict(self) -> dict:
        return asdict(self)


def normalize(text: str) -> str:
    plain = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
    return " ".join(re.sub(r"[^a-z0-9]+", " ", plain).split())


@lru_cache
def all_cities() -> tuple[City, ...]:
    """Every Colombian municipality with its coordinates (DANE, Divipola)."""
    path = Path(__file__).parent / "data" / "municipalities.json"
    return tuple(City(*row) for row in json.loads(path.read_text(encoding="utf-8")))


@lru_cache
def _city_index() -> dict[str, City]:
    by_name: dict[str, list[City]] = {}
    index: dict[str, City] = {}
    for city in all_cities():
        by_name.setdefault(normalize(city.name), []).append(city)
        index[normalize(city.label)] = city
    for name, cities in by_name.items():
        # A repeated name means its department capital, or nothing: guessing would misprice it.
        capitals = [c for c in cities if c.code.endswith("001")]
        if len(cities) == 1:
            index.setdefault(name, cities[0])
        elif len(capitals) == 1:
            index.setdefault(name, capitals[0])
    by_code = {city.code: city for city in all_cities()}
    for alias, code in ALIASES.items():
        index.setdefault(alias, by_code[code])
    return index


def find_city(text: str) -> City | None:
    return _city_index().get(normalize(text))


def road_km(lat: float, lng: float) -> float:
    """Estimated road distance from the store."""
    lat1, lng1, lat2, lng2 = map(math.radians, (settings.STORE_LATITUDE, settings.STORE_LONGITUDE, lat, lng))
    half = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lng2 - lng1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(half)) * ROAD_FACTOR


def total_grams(items: list[tuple[int | None, int]]) -> int:
    """Weight of (grams, quantity) pairs."""
    return sum((grams or DEFAULT_ITEM_GRAMS) * quantity for grams, quantity in items)


def _round_up(pesos: float) -> int:
    return math.ceil(pesos / 500) * 500


def _extra_kilos(grams: int, included_kg: int) -> int:
    """Started kilos beyond the ones the base rate includes."""
    return max(0, math.ceil(grams / 1000) - included_kg)


def local_cost(km: float, grams: int) -> int:
    cost = (
        settings.SHIPPING_LOCAL_MIN
        + max(0.0, km - settings.SHIPPING_LOCAL_INCLUDED_KM) * settings.SHIPPING_LOCAL_PER_KM
        + _extra_kilos(grams, settings.SHIPPING_LOCAL_INCLUDED_KG) * settings.SHIPPING_LOCAL_PER_KG
    )
    return min(_round_up(cost), settings.SHIPPING_LOCAL_MAX)


def national_cost(km: float, grams: int) -> int:
    base = next(cost for up_to, cost in settings.shipping_national_bands if km <= up_to)
    return _round_up(base + _extra_kilos(grams, 1) * settings.SHIPPING_NATIONAL_PER_KG)


def quote(city_text: str, grams: int, latitude: float | None = None, longitude: float | None = None) -> Quote:
    city = find_city(city_text)
    if city is None:
        return Quote(None, ZONE_UNKNOWN, None, grams, None)
    if city.code != PASTO_CODE:
        km = road_km(city.latitude, city.longitude)
        return Quote(city.label, ZONE_NATIONAL, round(km, 1), grams, national_cost(km, grams))

    km, exact = settings.SHIPPING_LOCAL_DEFAULT_KM, False
    if latitude is not None and longitude is not None:
        measured = road_km(latitude, longitude)
        if measured <= LOCAL_RADIUS_KM:
            km, exact = measured, True
    return Quote(city.label, ZONE_LOCAL, round(km, 1), grams, local_cost(km, grams), exact)
