"""Shipping weight of a product. The catalog has no measured weights, so it is read from the presentation."""

import re

DEFAULT_GRAMS = 250
# When the presentation says nothing useful ("Frasco líquido"), what that kind of product usually weighs.
CATEGORY_GRAMS = {"jarabes": 650, "bebidas": 650, "potencializadores": 650, "polvos": 500, "fibras": 500}
PACKAGING_GRAMS = 60

_NUMBER = r"(\d+(?:[.,]\d+)?)"
_SIZE = re.compile(_NUMBER + r"\s*(kg|g|ml|l|lb)\b", re.IGNORECASE)
# "x15 und 30ml", "25 sobres de 5 g": many units of the size that follows.
_MULTIPACK = re.compile(r"(\d+)\s*(?:und|unidades|sobres)\s*(?:de|x)?\s*" + _NUMBER + r"\s*(g|ml)\b", re.IGNORECASE)
_BOTTLES = re.compile(r"(\d+)\s*frascos", re.IGNORECASE)
_PIECES = re.compile(r"(\d+)\s*(?:softgels|c[aá]p\w*|perlas|tabletas?|unidades|und|goma\w*|gomita\w*)", re.IGNORECASE)
_GRAMS_PER_UNIT = {"kg": 1000, "g": 1, "ml": 1, "l": 1000, "lb": 454}
_GRAMS_PER_PIECE = 1.5


def _number(raw: str) -> float:
    return float(raw.replace(",", "."))


def _packed(content: float) -> int:
    """Content plus its container, to the next 10 g."""
    return -(-int(content * 1.1 + PACKAGING_GRAMS) // 10) * 10


def estimate_grams(name: str, presentation: str | None, category: str | None) -> int:
    default = CATEGORY_GRAMS.get(category or "", DEFAULT_GRAMS)
    for text in (presentation or "", name):
        size = _SIZE.search(text)
        multipack = _MULTIPACK.search(text)
        # "Caja 25 sobres de 5 g" is 125 g, but "360g (24 sobres x 15g)" already states the total.
        if multipack and size and size.start() >= multipack.start():
            return _packed(int(multipack[1]) * _number(multipack[2]))
        if size:
            return _packed(_number(size[1]) * _GRAMS_PER_UNIT[size[2].lower()])
        if bottles := _BOTTLES.search(text):
            return int(bottles[1]) * default
        if pieces := _PIECES.search(text):
            return _packed(int(pieces[1]) * _GRAMS_PER_PIECE)
    return default
