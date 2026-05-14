"""
SMTP Service — MailAI
Handles both:
  - Manual SMTP (App Passwords)
  - OAuth SMTP (Gmail, Outlook via XOAUTH2)
"""
import smtplib
import ssl
import json
import base64
import logging
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

logger = logging.getLogger(__name__)


def _build_html_body(reply_body: str, language: str, company_name: str) -> str:
    """
    Wrap the plain-text reply in a clean HTML email with proper
    RTL support for Arabic and correct typography for all languages.
    """
    is_rtl = (language == "ar")
    dir_attr = 'rtl' if is_rtl else 'ltr'
    text_align = 'right' if is_rtl else 'left'

    # Font selection per language
    if language == "ar":
        font_family = "'Tajawal', 'Arial', 'Tahoma', sans-serif"
        google_font = '<link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500&display=swap" rel="stylesheet"/>'
        font_size = "16px"
        line_height = "2.0"  # Arabic needs more line height
    elif language == "fr":
        font_family = "'Inter', 'Helvetica Neue', Arial, sans-serif"
        google_font = ''
        font_size = "15px"
        line_height = "1.7"
    else:  # English / default
        font_family = "'Helvetica Neue', Arial, sans-serif"
        google_font = ''
        font_size = "15px"
        line_height = "1.7"

    # Convert newlines to <br> for HTML
    html_body = reply_body.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
    html_body = html_body.replace('\n', '<br/>')

    return f"""<!DOCTYPE html>
<html lang="{language}" dir="{dir_attr}">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1.0"/>
  {google_font}
  <style>
    body {{ margin:0; padding:0; background:#f5f5f5; font-family:{font_family}; }}
    .wrapper {{ max-width:620px; margin:24px auto; background:#ffffff; border-radius:10px; overflow:hidden; border:1px solid #e0e0e0; }}
    .header {{ background:#1A1A1A; padding:20px 28px; }}
    .header span {{ color:#ffffff; font-size:18px; font-weight:600; font-family:{font_family}; }}
    .body {{ padding:28px; direction:{dir_attr}; text-align:{text_align}; }}
    .body p {{ font-size:{font_size}; line-height:{line_height}; color:#1A1A1A; margin:0 0 14px; font-family:{font_family}; }}
    .footer {{ padding:16px 28px; background:#f9f9f9; border-top:1px solid #eeeeee; direction:{dir_attr}; text-align:{text_align}; }}
    .footer p {{ font-size:12px; color:#888888; margin:0; font-family:{font_family}; }}
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="header"><span>{company_name}</span></div>
    <div class="body">
      <p>{html_body}</p>
    </div>
    <div class="footer"><p>{company_name} &mdash; Powered by MailAI</p></div>
  </div>
</body>
</html>"""



def _build_smtp_oauth2_string(user: str, access_token: str) -> str:
    """Build SASL XOAUTH2 string for SMTP AUTH."""
    auth_str = f"user={user}\x01auth=Bearer {access_token}\x01\x01"
    return base64.b64encode(auth_str.encode()).decode()


def _get_oauth_access_token_from_json(token_data: dict, provider: str) -> str:
    """
    Get a guaranteed-fresh OAuth access token for SMTP.
    Always refreshes via refresh_token first (access tokens expire in ~1h).
    Falls back to stored access_token if refresh fails.
    """
    import httpx
    from app.config import settings

    refresh_token = token_data.get("refresh_token", "")
    stored_access_token = token_data.get("access_token", "")

    # Always try to refresh first — same logic as imap_service
    if refresh_token:
        try:
            if provider == "google":
                r = httpx.post(
                    "https://oauth2.googleapis.com/token",
                    data={
                        "grant_type": "refresh_token",
                        "refresh_token": refresh_token,
                        "client_id": settings.GOOGLE_CLIENT_ID,
                        "client_secret": settings.GOOGLE_CLIENT_SECRET,
                    },
                    timeout=10,
                )
                r.raise_for_status()
                new_token = r.json().get("access_token", "")
                if new_token:
                    logger.info(f"SMTP: Refreshed OAuth access token via {provider}")
                    return new_token

            elif provider == "microsoft":
                tenant = settings.MICROSOFT_TENANT or "common"
                r = httpx.post(
                    f"https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token",
                    data={
                        "grant_type": "refresh_token",
                        "refresh_token": refresh_token,
                        "client_id": settings.MICROSOFT_CLIENT_ID,
                        "client_secret": settings.MICROSOFT_CLIENT_SECRET,
                        "scope": "https://outlook.office.com/SMTP.Send offline_access",
                    },
                    timeout=10,
                )
                r.raise_for_status()
                new_token = r.json().get("access_token", "")
                if new_token:
                    logger.info(f"SMTP: Refreshed OAuth access token via {provider}")
                    return new_token

        except Exception as e:
            logger.warning(f"SMTP OAuth token refresh failed ({provider}): {e} — falling back to stored token")

    # Fall back to stored access token if refresh failed
    if stored_access_token:
        logger.warning(f"SMTP: Using possibly-stale stored access token for {provider}")
        return stored_access_token

    return ""


def send_reply(
    to_email: str,
    subject: str,
    reply_body: str,
    smtp_host: str,
    smtp_user: str,
    smtp_password: str,    # May be plain password OR JSON-encoded OAuth token blob
    smtp_port: int = 465,
    oauth_provider: str = None,   # "google", "microsoft", "yahoo", or None
    language: str = "en",         # "ar", "fr", or "en" — controls HTML dir & font
    company_name: str = "Support",# Used in email header branding
) -> bool:
    """
    Send reply email via a company's SMTP server.
    Supports App Passwords and OAuth 2.0 (XOAUTH2).
    Emails are sent as HTML with proper RTL for Arabic and correct typography.
    """
    try:
        # Build both plain-text and HTML parts
        html_content = _build_html_body(reply_body, language, company_name)

        msg = MIMEMultipart("alternative")
        msg["Subject"] = f"Re: {subject}" if not subject.lower().startswith("re:") else subject
        msg["From"] = smtp_user
        msg["To"] = to_email
        # Attach plain first (fallback), then HTML (preferred)
        msg.attach(MIMEText(reply_body, "plain", "utf-8"))
        msg.attach(MIMEText(html_content, "html", "utf-8"))

        # Detect if smtp_password is an OAuth JSON blob
        token_data = None
        if oauth_provider and smtp_password.startswith("{"):
            try:
                token_data = json.loads(smtp_password)
            except json.JSONDecodeError:
                pass

        if token_data and oauth_provider in ("google", "microsoft"):
            # ── OAuth XOAUTH2 SMTP ─────────────────────────────────────
            access_token = _get_oauth_access_token_from_json(token_data, oauth_provider)
            if not access_token:
                logger.error(f"SMTP OAuth: could not obtain access token for {smtp_user}")
                return False

            # Gmail: port 587 STARTTLS with XOAUTH2
            # Outlook: port 587 STARTTLS with XOAUTH2
            if oauth_provider == "google":
                server_host = smtp_host or "smtp.gmail.com"
                server_port = 587
            else:  # microsoft
                server_host = smtp_host or "smtp.office365.com"
                server_port = 587

            context = ssl.create_default_context()
            with smtplib.SMTP(server_host, server_port) as server:
                server.ehlo()
                server.starttls(context=context)
                server.ehlo()
                # XOAUTH2 auth
                auth_string = _build_smtp_oauth2_string(smtp_user, access_token)
                server.docmd("AUTH", f"XOAUTH2 {auth_string}")
                server.sendmail(smtp_user, to_email, msg.as_string())

        else:
            # ── Plain password / App Password SMTP ────────────────────
            plain_password = smtp_password
            if token_data:
                # Yahoo fallback: use access_token as password
                plain_password = token_data.get("access_token", smtp_password)

            context = ssl.create_default_context()

            # Try SSL first (port 465), then STARTTLS (port 587)
            try:
                with smtplib.SMTP_SSL(smtp_host, 465, context=context) as server:
                    server.login(smtp_user, plain_password)
                    server.sendmail(smtp_user, to_email, msg.as_string())
            except Exception:
                # Fallback to STARTTLS port 587
                with smtplib.SMTP(smtp_host, 587) as server:
                    server.ehlo()
                    server.starttls(context=context)
                    server.ehlo()
                    server.login(smtp_user, plain_password)
                    server.sendmail(smtp_user, to_email, msg.as_string())

        logger.info(f"Reply sent to {to_email}")
        return True

    except Exception as e:
        logger.error(f"SMTP error sending to {to_email}: {e}")
        return False


def send_system_email(
    to_email: str,
    subject: str,
    body: str,
    smtp_host: str,
    smtp_user: str,
    smtp_password: str,
) -> bool:
    """Send system notification email (trial warnings, reports)."""
    return send_reply(to_email, subject, body, smtp_host, smtp_user, smtp_password)
