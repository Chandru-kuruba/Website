"""Branded email rendering and SMTP send (sync + fire-and-forget)."""
from datetime import datetime
from typing import List, Optional, Dict
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from email.mime.application import MIMEApplication
import re
import smtplib
import threading

from app.config import (
    LOGO_URL, PUBLIC_SITE_URL, OFFICIAL_EMAIL,
    SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM, SMTP_USE_SSL,
)
from app.db import logger
from app.services.helpers import new_id


def render_email_template(
    title: str,
    preheader: str,
    body_html: str,
    cta_label: Optional[str] = None,
    cta_url: Optional[str] = None,
) -> str:
    """Render a branded HTML email with logo, body, optional CTA and footer."""
    logo_url = LOGO_URL
    public_site = PUBLIC_SITE_URL
    cta_html = ""
    if cta_label and cta_url:
        cta_html = f"""
        <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0;">
          <tr>
            <td style="background:#002FA7;border-radius:2px;">
              <a href="{cta_url}" style="display:inline-block;padding:14px 28px;color:#ffffff;text-decoration:none;font-family:'Helvetica Neue',Arial,sans-serif;font-weight:700;font-size:14px;letter-spacing:0.02em;">{cta_label}</a>
            </td>
          </tr>
        </table>
        """
    logo_block = (
        f'<img src="{logo_url}" alt="Chand Web Technology" width="120" height="auto" style="display:block;max-width:120px;height:auto;border:0;outline:none;text-decoration:none;" />'
        if logo_url
        else '<div style="font-family:Georgia,serif;font-weight:bold;font-size:22px;color:#0A0A0A;">CHAND WEB TECHNOLOGY</div>'
    )

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>{title}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:'Helvetica Neue',Arial,sans-serif;color:#111827;">
<span style="display:none!important;visibility:hidden;opacity:0;color:transparent;height:0;width:0;overflow:hidden;mso-hide:all;">{preheader}</span>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f4f4f5;">
  <tr>
    <td align="center" style="padding:32px 16px;">
      <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background:#ffffff;border:1px solid #e5e7eb;border-radius:4px;">
        <tr>
          <td style="padding:28px 32px;border-bottom:1px solid #e5e7eb;background:#ffffff;">
            <table role="presentation" width="100%"><tr>
              <td>{logo_block}</td>
              <td align="right" style="font-family:'Helvetica Neue',Arial,sans-serif;font-size:11px;color:#6b7280;letter-spacing:0.15em;text-transform:uppercase;">CIN U62012KA2025PTC201894</td>
            </tr></table>
          </td>
        </tr>
        <tr>
          <td style="padding:36px 32px 12px 32px;font-family:'Helvetica Neue',Arial,sans-serif;color:#111827;line-height:1.6;font-size:15px;">
            <h1 style="margin:0 0 16px 0;font-size:24px;line-height:1.25;font-weight:700;letter-spacing:-0.01em;color:#0A0A0A;">{title}</h1>
            <div style="color:#374151;">
              {body_html}
            </div>
            {cta_html}
          </td>
        </tr>
        <tr><td style="padding:0 32px;"><div style="height:1px;background:#e5e7eb;"></div></td></tr>
        <tr>
          <td style="padding:24px 32px 32px 32px;font-family:'Helvetica Neue',Arial,sans-serif;font-size:12px;color:#6b7280;line-height:1.6;">
            <div style="font-weight:600;color:#111827;">CHAND WEB TECHNOLOGY PRIVATE LIMITED</div>
            <div>Karnataka, India · Incorporated 24 April 2025</div>
            <div style="margin-top:8px;">
              <a href="mailto:{OFFICIAL_EMAIL}" style="color:#002FA7;text-decoration:none;">{OFFICIAL_EMAIL}</a>
              &nbsp;·&nbsp;
              <a href="{public_site}" style="color:#002FA7;text-decoration:none;">{public_site.replace('https://','').replace('http://','')}</a>
            </div>
            <div style="margin-top:14px;color:#9ca3af;font-size:11px;">
              You received this email because you contacted us or booked a meeting through our website.
              If this was unexpected, simply reply to this email and we'll sort it out.
            </div>
          </td>
        </tr>
      </table>
      <div style="font-family:'Helvetica Neue',Arial,sans-serif;font-size:11px;color:#9ca3af;margin-top:16px;">© {datetime.now().year} CHAND WEB TECHNOLOGY PRIVATE LIMITED · All rights reserved.</div>
    </td>
  </tr>
</table>
</body>
</html>"""


def html_to_text(html: str) -> str:
    """Quick HTML -> plain text fallback for the multipart text part."""
    txt = re.sub(r"<br\s*/?>", "\n", html)
    txt = re.sub(r"</p>", "\n\n", txt)
    txt = re.sub(r"<[^>]+>", "", txt)
    txt = re.sub(r"\n{3,}", "\n\n", txt).strip()
    return txt


def send_email(
    to_email: str,
    subject: str,
    html_body: str,
    text_body: Optional[str] = None,
    attachments: Optional[List[Dict]] = None,
) -> bool:
    # Provider switch — DB-controlled, no restart needed.
    try:
        from app.services.email_provider import (
            get_active_provider, send_via_resend, send_via_zepto,
        )
        provider = get_active_provider()
        if provider == "resend":
            ok = send_via_resend(to_email, subject, html_body, text_body, attachments)
            if ok:
                return True
            logger.info("[EMAIL] Resend send failed — falling back to SMTP for this send")
        elif provider == "zepto":
            ok = send_via_zepto(to_email, subject, html_body, text_body, attachments)
            if ok:
                return True
            logger.info("[EMAIL] ZeptoMail send failed — falling back to SMTP for this send")
    except Exception as e:  # pragma: no cover
        logger.error(f"[EMAIL] provider lookup failed, defaulting to SMTP :: {e}")

    smtp_host = SMTP_HOST
    smtp_port = SMTP_PORT or 587
    smtp_user = SMTP_USER
    smtp_pass = SMTP_PASS
    smtp_from = SMTP_FROM or "noreply@chandwebtech.com"
    use_ssl = SMTP_USE_SSL

    if not smtp_host or not smtp_user:
        logger.info(f"[EMAIL MOCK] to={to_email} subject={subject} attachments={len(attachments or [])}")
        logger.info(f"[EMAIL MOCK] body_preview={(text_body or html_body)[:200]}")
        return True

    try:
        outer = MIMEMultipart("mixed") if attachments else MIMEMultipart("alternative")
        outer["Subject"] = subject
        outer["From"] = f"Chand Web Technology <{smtp_from}>"
        outer["To"] = to_email
        outer["Reply-To"] = OFFICIAL_EMAIL or "chandru@chandwebtechnology.com"
        outer["Message-ID"] = f"<{new_id()}@chandwebtechnology.com>"
        outer["List-Unsubscribe"] = f"<mailto:{OFFICIAL_EMAIL or 'chandru@chandwebtechnology.com'}?subject=unsubscribe>"
        outer["X-Mailer"] = "Chand Web Tech Platform"
        outer["MIME-Version"] = "1.0"

        plain = text_body or html_to_text(html_body)
        if attachments:
            alt = MIMEMultipart("alternative")
            alt.attach(MIMEText(plain, "plain", "utf-8"))
            alt.attach(MIMEText(html_body, "html", "utf-8"))
            outer.attach(alt)
            for att in attachments:
                if not att or not att.get("content"):
                    continue
                mime = att.get("mime") or "application/octet-stream"
                maintype, _, subtype = mime.partition("/")
                if maintype == "application":
                    part = MIMEApplication(att["content"], _subtype=subtype or "octet-stream")
                else:
                    from email.mime.base import MIMEBase
                    from email import encoders
                    part = MIMEBase(maintype or "application", subtype or "octet-stream")
                    part.set_payload(att["content"])
                    encoders.encode_base64(part)
                part.add_header(
                    "Content-Disposition",
                    "attachment",
                    filename=att.get("filename", "attachment.bin"),
                )
                outer.attach(part)
        else:
            outer.attach(MIMEText(plain, "plain", "utf-8"))
            outer.attach(MIMEText(html_body, "html", "utf-8"))

        if use_ssl:
            with smtplib.SMTP_SSL(smtp_host, smtp_port, timeout=20) as s:
                s.login(smtp_user, smtp_pass)
                s.sendmail(smtp_from, [to_email], outer.as_string())
        else:
            with smtplib.SMTP(smtp_host, smtp_port, timeout=20) as s:
                s.ehlo()
                s.starttls()
                s.ehlo()
                s.login(smtp_user, smtp_pass)
                s.sendmail(smtp_from, [to_email], outer.as_string())
        logger.info(f"[EMAIL SENT] to={to_email} subject={subject} attachments={len(attachments or [])}")
        return True
    except Exception as e:
        logger.error(f"[EMAIL ERROR] to={to_email} :: {e}")
        return False


def send_email_async(
    to_email: str,
    subject: str,
    html_body: str,
    text_body: Optional[str] = None,
    attachments: Optional[List[Dict]] = None,
    category: str = "client",
    delay_seconds: Optional[int] = None,
    event_key: Optional[str] = None,
) -> None:
    """Enqueue an email onto the rate-limited persistent queue.

    Prefer passing ``event_key`` (from ``email_events.EMAIL_EVENTS``) — that
    decides BOTH the category/delay (looked up from the registry) AND which
    sender identity is used. ``category`` is kept only for legacy call sites.
    """
    # Import locally to avoid an import cycle (email_queue imports send_email).
    from app.services.email_queue import enqueue_email
    enqueue_email(
        to_email=to_email,
        subject=subject,
        html_body=html_body,
        text_body=text_body,
        attachments=attachments,
        category=category,
        delay_seconds=delay_seconds,
        event_key=event_key,
    )
