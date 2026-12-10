from typing import Any

from pydantic import BaseModel, EmailStr


class CartItemUpdate(BaseModel):
    quantity: int
    source: str | None = None


class CheckoutRequest(BaseModel):
    cart_token: str
    customer_name: str
    customer_phone: str
    customer_city: str
    customer_address: str
    customer_neighborhood: str | None = None
    notes: str | None = None


class CustomerRegistration(BaseModel):
    name: str
    email: EmailStr
    phone: str
    password: str
    consent: bool


class CustomerLogin(BaseModel):
    identifier: str  # email or mobile number
    password: str


class CouponCheck(BaseModel):
    cart_token: str


class StatusUpdate(BaseModel):
    status: str


AnyDict = dict[str, Any]
