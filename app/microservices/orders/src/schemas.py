from typing import Any

from pydantic import BaseModel, EmailStr, Field, model_validator


class CartItemUpdate(BaseModel):
    quantity: int
    source: str | None = None


class Destination(BaseModel):
    """Where an order goes. The exact location is optional and only refines the rate inside Pasto."""

    customer_city: str
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)

    @model_validator(mode="after")
    def location_is_complete(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("latitude y longitude van juntas")
        return self


class ShippingQuoteRequest(Destination):
    cart_token: str


class CheckoutRequest(Destination):
    cart_token: str
    customer_name: str
    customer_phone: str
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
