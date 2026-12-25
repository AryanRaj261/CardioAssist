"""SMTP email sender for password reset links (uses Python stdlib only)."""
from __future__ import annotations

import logging
import smtplib
from email.message import EmailMessage

logger = logging.getLogger(__name__)


def send_password_reset_email(
    recipient_email: str,
    reset_url: str,
    smtp_host: str,
    smtp_port: int,
    smtp_user: str,
    smtp_password: str,
    smtp_from: str,
) -> bool:
    """Send a password reset email when SMTP is configured. Returns True if sent via SMTP."""
    if not smtp_host:
        logger.info(
            "Password reset generated without SMTP configured",
            extra={"safe_fields": {"event": "password_reset_email_skipped"}},
        )
        return False

    msg = EmailMessage()
    msg["Subject"] = "Reset your CardioAssist password"
    msg["From"] = smtp_from
    msg["To"] = recipient_email
    msg.set_content(
        "A password reset was requested for your CardioAssist account.\n\n"
        f"Reset link (valid for 30 minutes):\n{reset_url}\n\n"
        "If you did not request this, you can safely ignore this email."
    )

    with smtplib.SMTP(smtp_host, smtp_port, timeout=15) as server:
        server.starttls()
        if smtp_user and smtp_password:
            server.login(smtp_user, smtp_password)
        server.send_message(msg)
    return True


def _send_email(
    recipient_email: str,
    subject: str,
    body: str,
    smtp_host: str,
    smtp_port: int,
    smtp_user: str,
    smtp_password: str,
    smtp_from: str,
    event_name: str,
) -> bool:
    if not smtp_host:
        logger.info(
            "Email skipped because SMTP is not configured",
            extra={"safe_fields": {"event": event_name}},
        )
        return False

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = smtp_from
    msg["To"] = recipient_email
    msg.set_content(body)

    with smtplib.SMTP(smtp_host, smtp_port, timeout=15) as server:
        server.starttls()
        if smtp_user and smtp_password:
            server.login(smtp_user, smtp_password)
        server.send_message(msg)
    return True


def send_otp_email(
    recipient_email: str,
    code: str,
    ttl_minutes: int,
    smtp_host: str,
    smtp_port: int,
    smtp_user: str,
    smtp_password: str,
    smtp_from: str,
) -> bool:
    """Send a 6-digit one-time sign-in code via SMTP when configured."""
    return _send_email(
        recipient_email=recipient_email,
        subject="Your CardioAssist sign-in code",
        body=(
            f"Your 6-digit CardioAssist sign-in code is: {code}\n\n"
            f"This code expires in {ttl_minutes} minutes and can only be used once.\n"
            "If you did not request this, you can safely ignore this email."
        ),
        smtp_host=smtp_host,
        smtp_port=smtp_port,
        smtp_user=smtp_user,
        smtp_password=smtp_password,
        smtp_from=smtp_from,
        event_name="email_otp_skipped",
    )


def send_magic_link_email(
    recipient_email: str,
    magic_url: str,
    ttl_minutes: int,
    smtp_host: str,
    smtp_port: int,
    smtp_user: str,
    smtp_password: str,
    smtp_from: str,
) -> bool:
    """Send a single-use passwordless sign-in link via SMTP when configured."""
    return _send_email(
        recipient_email=recipient_email,
        subject="Sign in to CardioAssist",
        body=(
            "Click the link below to sign in to your CardioAssist account:\n\n"
            f"{magic_url}\n\n"
            f"This link expires in {ttl_minutes} minutes and can only be used once.\n"
            "If you did not request this, you can safely ignore this email."
        ),
        smtp_host=smtp_host,
        smtp_port=smtp_port,
        smtp_user=smtp_user,
        smtp_password=smtp_password,
        smtp_from=smtp_from,
        event_name="magic_link_skipped",
    )
