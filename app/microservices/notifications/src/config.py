from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration for the notifications service, loaded from the environment."""

    database_url: str = "postgresql+asyncpg://salud:salud@postgres:5432/salud_notifications"
    internal_token: str = "change-me"

    # Twilio. While the account SID or token is missing, messages are recorded as
    # "skipped" instead of sent, so orders never depend on SMS being configured.
    twilio_account_sid: str = ""
    twilio_auth_token: str = ""
    # Either a Twilio phone number (E.164) or a Messaging Service SID (MG...).
    twilio_from_number: str = ""
    twilio_messaging_service_sid: str = ""
    twilio_api_base: str = "https://api.twilio.com"

    # Who gets the "new order" SMS: comma-separated E.164 numbers. SMS only; the
    # WhatsApp order button uses BUSINESS_WHATSAPP in the business service.
    order_sms_to: str = "+573043486001,+573245710972"

    # Outgoing email (welcome coupons). Any SMTP provider works: Gmail with an app
    # password, Resend, Brevo... Port 465 is TLS from the start, any other uses STARTTLS.
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    email_from: str = ""
    store_url: str = "https://saludinteligente.lat"

    @property
    def email_configured(self) -> bool:
        return bool(self.smtp_host and self.smtp_username and self.smtp_password and self.email_from)

    @property
    def sms_missing(self) -> list[str]:
        """Names (never values) of the Twilio variables still to be set."""
        missing = []
        if not self.twilio_account_sid:
            missing.append("TWILIO_ACCOUNT_SID")
        if not self.twilio_auth_token:
            missing.append("TWILIO_AUTH_TOKEN")
        if not (self.twilio_from_number or self.twilio_messaging_service_sid):
            missing.append("TWILIO_FROM_NUMBER")
        return missing

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @property
    def sms_configured(self) -> bool:
        has_sender = bool(self.twilio_from_number or self.twilio_messaging_service_sid)
        return bool(self.twilio_account_sid and self.twilio_auth_token and has_sender)

    @property
    def order_sms_recipients(self) -> list[str]:
        """Every number in ORDER_SMS_TO, in order, without blanks or repeats."""
        numbers = (part.strip() for part in self.order_sms_to.split(","))
        return list(dict.fromkeys(number for number in numbers if number))


settings = Settings()
