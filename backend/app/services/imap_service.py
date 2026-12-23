"""
IMAP Service — MailAI
Handles both:
  - Manual IMAP connections (App Passwords)
  - OAuth IMAP connections (Gmail XOAUTH2, Outlook XOAUTH2)
    When oauth_provider is set, imap_password_encrypted contains a JSON
    blob with access_token / refresh_token from the OAuth flow.
"""
import imaplib
import email
import json
import logging
from email.header import decode_header
from typing import List, Dict, Optional

logger = logging.getLogger(__name__)

# Will be set by scheduler to allow token persistence
_db_session_factory = None


# ─── String helpers ───────────────────────────────────────────────────────────

def decode_str(value, encoding=None):
    """Safely decode email header strings."""
    if isinstance(value, bytes):
        return value.decode(encoding or "utf-8", errors="replace")
    return value or ""


def get_body(msg) -> str:
    """Extract plain text body from email message."""
    body = ""
    if msg.is_multipart():
        for part in msg.walk():
            ct = part.get_content_type()
            disp = str(part.get("Content-Disposition", ""))
            if ct == "text/plain" and "attachment" not in disp:
                charset = part.get_content_charset() or "utf-8"
                payload = part.get_payload(decode=True)
                if payload:
                    body = payload.decode(charset, errors="replace")
                break
    else:
        charset = msg.get_content_charset() or "utf-8"
        payload = msg.get_payload(decode=True)
        if payload:
            body = payload.decode(charset, errors="replace")
    return body.strip()


# ─── OAuth Token Refresh ──────────────────────────────────────────────────────

REVOKED_MSG = {
    "google": "Google access expired or was revoked. Reconnect Gmail in Settings.",
    "microsoft": "Microsoft access expired or was revoked. Reconnect Outlook in Settings.",
}


def _refresh_access_token(provider: str, refresh_token: str) -> tuple[str, str, str]:
    """Trade a refresh token for a new access token.

    Returns (access_token, new_refresh_token_or_empty, error_message_or_empty). Microsoft rotates
    refresh tokens, so the new one must be stored or the connection dies when the old one expires.
    """
    import httpx
    from app.config import settings
    if provider == "google":
        url = "https://oauth2.googleapis.com/token"
        data = {"client_id": settings.GOOGLE_CLIENT_ID, "client_secret": settings.GOOGLE_CLIENT_SECRET}
    else:
        url = f"https://login.microsoftonline.com/{settings.MICROSOFT_TENANT or 'common'}/oauth2/v2.0/token"
        data = {
            "client_id": settings.MICROSOFT_CLIENT_ID, "client_secret": settings.MICROSOFT_CLIENT_SECRET,
            "scope": "https://outlook.office.com/IMAP.AccessAsUser.All https://outlook.office.com/SMTP.Send offline_access",
        }
    try:
        r = httpx.post(url, data={"grant_type": "refresh_token", "refresh_token": refresh_token, **data}, timeout=10)
        body = r.json() if r.content else {}
        if r.status_code >= 400:
            logger.error(f"{provider} token refresh failed: {body.get('error')} {str(body.get('error_description', ''))[:120]}")
            if body.get("error") in ("invalid_grant", "unauthorized_client", "invalid_client"):
                return "", "", REVOKED_MSG[provider]
            return "", "", f"{provider.title()} sign-in is temporarily unavailable."
        return body.get("access_token", ""), body.get("refresh_token", ""), ""
    except Exception as e:
        logger.error(f"{provider} token refresh failed: {e}")
        return "", "", f"{provider.title()} sign-in is temporarily unavailable."


def _build_oauth2_string(user: str, access_token: str) -> str:
    """Build the SASL XOAUTH2 string for IMAP."""
    return f"user={user}\x01auth=Bearer {access_token}\x01\x01"


# ─── IMAP Fetch ───────────────────────────────────────────────────────────────

def fetch_company_emails(
    imap_host: str,
    imap_user: str,
    imap_password: str,   # May be plain password OR JSON-encoded token blob
    limit: int = 5,
    oauth_provider: str = None,   # "google", "microsoft", "yahoo", or None
    company_id: str = None,       # Passed so we can persist refreshed tokens
) -> tuple[List[Dict], Optional[str], Optional[str]]:
    """
    Connect to a company's IMAP inbox and fetch unseen emails.
    Returns (emails, new_encrypted_token_or_None, error_message_or_None).
    Supports both App Password (manual) and OAuth 2.0 (XOAUTH2) connections.
    """
    from app.utils.encryption import encrypt, decrypt
    emails = []
    new_encrypted_token = None
    error = None
    try:
        # Detect if password field contains OAuth token JSON
        token_data = None
        if oauth_provider and imap_password and imap_password.startswith("{"):
            try:
                token_data = json.loads(imap_password)
            except json.JSONDecodeError:
                pass

        # Try to decrypt if it looks like an encrypted blob (not raw JSON)
        if oauth_provider and imap_password and not imap_password.startswith("{"):
            try:
                decrypted = decrypt(imap_password)
                if decrypted and decrypted.startswith("{"):
                    token_data = json.loads(decrypted)
            except Exception:
                pass

        mail = imaplib.IMAP4_SSL(imap_host, 993)

        if token_data and oauth_provider in ("google", "microsoft"):
            # ── OAuth XOAUTH2 login with auto-refresh ────────────────────
            access_token, new_refresh, refresh_error = "", "", ""
            if token_data.get("refresh_token"):
                access_token, new_refresh, refresh_error = _refresh_access_token(oauth_provider, token_data["refresh_token"])
            if not access_token:
                logger.error(f"[{imap_user}] OAuth access token unavailable — skipping")
                return [], None, refresh_error or REVOKED_MSG.get(oauth_provider, "Sign-in expired. Reconnect in Settings.")

            # Persist the fresh token (and Microsoft's rotated refresh token) for the next run
            token_data["access_token"] = access_token
            if new_refresh:
                token_data["refresh_token"] = new_refresh
            new_encrypted_token = encrypt(json.dumps(token_data))

            auth_string = _build_oauth2_string(imap_user, access_token)
            try:
                mail.authenticate("XOAUTH2", lambda x: auth_string)
                logger.info(f"[{imap_user}] OAuth XOAUTH2 login successful ({oauth_provider})")
            except imaplib.IMAP4.error as e:
                logger.error(f"[{imap_user}] XOAUTH2 login failed after refresh: {e}")
                return [], new_encrypted_token, "The mail server refused Royaa's sign-in. Reconnect your email in Settings."
        else:
            # ── Plain password / App Password login ──────────────────────
            plain_password = imap_password
            if token_data:
                plain_password = token_data.get("access_token", imap_password)
            mail.login(imap_user, plain_password)
            logger.info(f"[{imap_user}] Plain login successful")

        mail.select("INBOX")
        _, data = mail.search(None, "UNSEEN")
        ids = data[0].split()
        logger.info(f"[{imap_user}] Found {len(ids)} unseen email(s).")

        # Limit per poll cycle
        ids = ids[-limit:]

        for num in ids:
            _, msg_data = mail.fetch(num, "(RFC822)")
            raw = msg_data[0][1]
            msg = email.message_from_bytes(raw)

            subj_parts = decode_header(msg["Subject"] or "")
            subject = " ".join(decode_str(t, enc) for t, enc in subj_parts)

            sender = msg.get("From", "unknown")
            date_hdr = msg.get("Date", "")

            # Build a stable message_id — fall back to a hash of key headers
            message_id = msg.get("Message-ID", "").strip()
            if not message_id:
                import hashlib
                raw_key = f"{sender}|{subject}|{date_hdr}"
                message_id = f"<generated-{hashlib.md5(raw_key.encode()).hexdigest()}@mailai>"
                logger.debug(f"[{imap_user}] Generated fallback message_id for email: {message_id}")

            body = get_body(msg)

            # Mark as SEEN IMMEDIATELY — prevents re-fetch if processing fails below
            mail.store(num, "+FLAGS", "\\Seen")

            emails.append({
                "message_id": message_id,
                "sender": sender,
                "subject": subject,
                "body": body,
            })

        mail.logout()

    except imaplib.IMAP4.error as e:
        logger.error(f"IMAP auth error for {imap_user}: {e}")
        error = "The email address or app password was rejected. Create a new app password and reconnect."
    except (OSError, TimeoutError) as e:
        logger.error(f"IMAP network error for {imap_user}: {e}")
        error = None   # transient: don't alarm the user over one network blip
    except Exception as e:
        logger.error(f"IMAP error for {imap_user}: {e}")

    return emails, new_encrypted_token, error


# ─── Legacy fallback ─────────────────────────────────────────────────────────

def fetch_unseen_emails() -> List[Dict]:
    """Deprecated single-tenant fetch — do not use in new code."""
    return []
