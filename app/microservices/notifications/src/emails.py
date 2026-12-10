import asyncio
import logging
import smtplib
import ssl
from email.message import EmailMessage
from html import escape

from .config import settings
from .sms import SendResult

logger = logging.getLogger("notifications.email")


def coupon_email(event) -> EmailMessage:
    """The welcome coupon, as plain text plus a simple HTML version."""
    expires = event.expires_on.strftime("%d/%m/%Y")
    first_name = " ".join(event.name.split()).split(" ")[0]
    message = EmailMessage()
    message["Subject"] = f"Tu cupón de {event.percent}% en Salud Inteligente"
    message["From"] = settings.email_from
    message["To"] = event.email
    message.set_content(
        f"Hola {first_name},\n\n"
        "Gracias por crear tu cuenta en Salud Inteligente. Este es tu cupón:\n\n"
        f"    {event.code}\n\n"
        f"Te da {event.percent}% de descuento en tu primera compra y se aplica solo cuando pides "
        f"con tu cuenta. Vence el {expires} y no aplica a algunos productos seleccionados.\n\n"
        f"Ir a la tienda: {settings.store_url}/catalogo\n\n"
        "Si no creaste tú esta cuenta, escríbenos.\n"
    )
    message.add_alternative(
        f"""\
<div style="background:#E6EEE7;padding:32px 16px;font-family:Arial,sans-serif;color:#18221C">
  <div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:12px;padding:32px">
    <p style="margin:0;font-family:Georgia,serif;font-size:20px;font-weight:bold;color:#1F3D2B">Salud Inteligente</p>
    <p style="margin:24px 0 0;font-size:16px;line-height:24px">Hola {escape(first_name)}, gracias por crear tu cuenta. Este es tu cupón de {event.percent}% de descuento:</p>
    <p style="margin:24px 0;padding:16px;border:2px dashed #3F7D58;border-radius:12px;text-align:center;font-size:24px;font-weight:bold;color:#1F3D2B">{escape(event.code)}</p>
    <p style="margin:0;font-size:14px;line-height:20px;color:#5E6F63">Se aplica solo en tu primera compra cuando pides con tu cuenta. Vence el {expires} y no aplica a algunos productos seleccionados.</p>
    <p style="margin:24px 0 0"><a href="{escape(settings.store_url)}/catalogo" style="display:inline-block;background:#1F3D2B;color:#ffffff;padding:12px 24px;border-radius:999px;text-decoration:none;font-size:14px">Ir a la tienda</a></p>
    <p style="margin:24px 0 0;font-size:12px;color:#5E6F63">Si no creaste tú esta cuenta, escríbenos.</p>
  </div>
</div>
""",
        subtype="html",
    )
    return message


def _deliver(message: EmailMessage) -> None:
    tls = ssl.create_default_context()  # verifies the server's certificate
    if settings.smtp_port == 465:
        server = smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=15, context=tls)
    else:
        server = smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15)
    with server:
        if settings.smtp_port != 465:
            server.starttls(context=tls)
        server.login(settings.smtp_username, settings.smtp_password)
        server.send_message(message)


async def send_email(message: EmailMessage) -> SendResult:
    """Send one email over SMTP. Never raises."""
    if not settings.email_configured:
        return SendResult(status="skipped", error="El correo no está configurado")
    try:
        await asyncio.to_thread(_deliver, message)
    except (OSError, smtplib.SMTPException) as exc:
        # The class name only: SMTP error texts can echo the account or the recipient.
        error = f"No se pudo enviar el correo ({type(exc).__name__})"
        logger.error(error)
        return SendResult(status="failed", error=error)
    return SendResult(status="sent")
