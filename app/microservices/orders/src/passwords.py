"""Password hashing with scrypt. The stored value is "salt$digest", both in hex."""

import asyncio
import hashlib
import hmac
import secrets


def _digest(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(password.encode(), salt=salt, n=2**15, r=8, p=1, maxmem=64 * 1024 * 1024)


def _hash(password: str) -> str:
    salt = secrets.token_bytes(16)
    return f"{salt.hex()}${_digest(password, salt).hex()}"


def _verify(password: str, stored: str) -> bool:
    salt, digest = stored.split("$")
    return hmac.compare_digest(_digest(password, bytes.fromhex(salt)), bytes.fromhex(digest))


# Checked when the email is unknown, so both failures take the same time.
UNKNOWN_USER_HASH = _hash(secrets.token_hex(16))


# scrypt is slow on purpose: run it off the event loop.
async def hash_password(password: str) -> str:
    return await asyncio.to_thread(_hash, password)


async def verify_password(password: str, stored: str) -> bool:
    return await asyncio.to_thread(_verify, password, stored)
