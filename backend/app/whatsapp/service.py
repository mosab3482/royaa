"""
Meta Graph API helpers — Royaa

WhatsApp Cloud API, WhatsApp Embedded Signup (v4), and Messenger / Instagram
messaging through a connected Facebook Page.
"""
import hashlib
import hmac
import logging
from typing import Optional, Tuple

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

TIMEOUT = 15.0


def graph_url(path: str) -> str:
    return f"https://graph.facebook.com/{settings.META_GRAPH_VERSION}/{path.lstrip('/')}"


def meta_app_ready() -> bool:
    return bool(settings.META_APP_ID and settings.META_APP_SECRET)


class MetaError(Exception):
    """A Graph API call failed. `message` is safe to show to the business owner."""


def _error_text(r: httpx.Response) -> Tuple[int, int, str]:
    try:
        err = r.json().get("error", {})
    except Exception:
        err = {}
    return err.get("code", 0), err.get("error_subcode", 0), err.get("message", "") or f"HTTP {r.status_code}"


def _call(method: str, path: str, token: Optional[str] = None, **kwargs) -> dict:
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    try:
        with httpx.Client(timeout=TIMEOUT) as client:
            r = client.request(method, graph_url(path), headers=headers, **kwargs)
    except httpx.HTTPError as e:
        logger.error(f"Meta {method} {path}: {e}")
        raise MetaError("Could not reach Meta. Please try again in a minute.")
    if r.status_code >= 400:
        code, sub, msg = _error_text(r)
        logger.warning(f"Meta {method} {path} failed: status={r.status_code} code={code}/{sub} msg={msg[:200]}")
        if r.status_code == 401 or code == 190:
            raise MetaError("Meta rejected the access token. Reconnect and try again.")
        if code == 10 or code == 200:
            raise MetaError("Missing permission on Meta. Approve every permission in the Meta window.")
        raise MetaError(f"Meta error: {msg}")
    return r.json() if r.content else {}


# ── Webhook signature ─────────────────────────────────────────────────────────

def signature_ok(raw_body: bytes, header: Optional[str]) -> bool:
    """Check X-Hub-Signature-256. Passes when no app secret is configured (manual setups)."""
    if not settings.META_APP_SECRET:
        return True
    if not header or not header.startswith("sha256="):
        return False
    expected = hmac.new(settings.META_APP_SECRET.encode(), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, header[7:])


# ── OAuth ─────────────────────────────────────────────────────────────────────

def exchange_code(code: str) -> str:
    """Exchange the code from FB.login (5-minute TTL) for an access token."""
    if not meta_app_ready():
        raise MetaError("One-click connection is not configured on this server.")
    data = _call("GET", "oauth/access_token", params={
        "client_id": settings.META_APP_ID,
        "client_secret": settings.META_APP_SECRET,
        "code": code,
    })
    token = data.get("access_token")
    if not token:
        raise MetaError("Meta did not return an access token. Please try again.")
    return token


# ── WhatsApp ──────────────────────────────────────────────────────────────────

def verify_whatsapp_credentials(phone_number_id: str, access_token: str) -> Tuple[bool, str, Optional[str]]:
    """Check a Phone Number ID + token pair. Returns (ok, message, display_phone_number)."""
    try:
        data = _call("GET", phone_number_id, access_token,
                     params={"fields": "display_phone_number,verified_name"})
    except MetaError as e:
        msg = str(e)
        if "Meta error" in msg:
            msg = "Phone Number ID not found. Copy it again from Meta → WhatsApp → API Setup."
        return False, msg, None
    return True, "WhatsApp connected", data.get("display_phone_number", "")


def onboard_whatsapp(code: str, phone_number_id: str, waba_id: str, pin: str) -> Tuple[str, str]:
    """
    Finish Embedded Signup: token exchange, webhook subscription, phone registration.
    Returns (access_token, display_phone_number).
    """
    token = exchange_code(code)
    _call("POST", f"{waba_id}/subscribed_apps", token)
    info = _call("GET", phone_number_id, token,
                 params={"fields": "display_phone_number,is_on_biz_app,platform_type"})
    # Numbers shared with the WhatsApp Business app (coexistence) are already registered.
    if not info.get("is_on_biz_app"):
        try:
            _call("POST", f"{phone_number_id}/register", token,
                  json={"messaging_product": "whatsapp", "pin": pin})
        except MetaError as e:
            if "already registered" not in str(e).lower():
                raise
    return token, info.get("display_phone_number", "")


def send_whatsapp_message(to_number: str, message_body: str, phone_number_id: str, access_token: str) -> bool:
    try:
        _call("POST", f"{phone_number_id}/messages", access_token, json={
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": to_number,
            "type": "text",
            "text": {"preview_url": False, "body": message_body[:4096]},
        })
        return True
    except MetaError as e:
        logger.error(f"WhatsApp send to {to_number[-4:]} failed: {e}")
        return False


# ── Facebook Page: Messenger + Instagram ──────────────────────────────────────

PAGE_FIELDS = "messages,messaging_postbacks"


def list_pages(user_token: str) -> list[dict]:
    """Pages the user manages, each with a Page token and its linked Instagram account."""
    data = _call("GET", "me/accounts", user_token, params={
        "fields": "id,name,access_token,instagram_business_account{id,username}",
        "limit": 50,
    })
    pages = []
    for p in data.get("data", []):
        ig = p.get("instagram_business_account") or {}
        pages.append({
            "id": p["id"], "name": p.get("name", ""), "token": p.get("access_token", ""),
            "instagram_id": ig.get("id"), "instagram_username": ig.get("username"),
        })
    return pages


def subscribe_page(page_id: str, page_token: str) -> None:
    _call("POST", f"{page_id}/subscribed_apps", page_token, params={"subscribed_fields": PAGE_FIELDS})


def unsubscribe_page(page_id: str, page_token: str) -> None:
    try:
        _call("DELETE", f"{page_id}/subscribed_apps", page_token)
    except MetaError:
        pass


def send_page_message(page_id: str, page_token: str, recipient_id: str, text: str, limit: int = 2000) -> bool:
    """Send a reply on Messenger or Instagram (both go through the Page). Messenger allows 2000 chars, Instagram 1000."""
    try:
        _call("POST", f"{page_id}/messages", page_token, json={
            "recipient": {"id": recipient_id},
            "messaging_type": "RESPONSE",
            "message": {"text": text[:limit]},
        })
        return True
    except MetaError as e:
        logger.error(f"Page message to …{recipient_id[-4:]} failed: {e}")
        return False
