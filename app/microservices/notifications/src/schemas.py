from datetime import date, datetime

from pydantic import BaseModel, EmailStr, Field


class OrderLine(BaseModel):
    name: str
    quantity: int = Field(ge=1)


class OrderCreatedEvent(BaseModel):
    order_code: str
    customer_name: str
    customer_phone: str
    customer_city: str
    customer_address: str | None = None
    customer_neighborhood: str | None = None
    items: list[OrderLine] = Field(min_length=1)
    total: int | None = None
    has_unpriced: bool = False


class CouponIssuedEvent(BaseModel):
    name: str
    email: EmailStr
    code: str
    percent: int
    expires_on: date


class NotificationOut(BaseModel):
    id: int
    channel: str
    event: str
    recipient: str
    body: str
    order_code: str | None
    status: str
    provider_id: str | None
    error: str | None
    created_at: datetime

    model_config = {"from_attributes": True}
