"""
WhatsApp Business API Service — Royaa
Sends reply messages via Meta's Cloud API (v18.0).
"""
import httpx
import logging
from typing import Tuple, Optional

logger = logging.getLogger(__name__)

GRAPH_API_BASE = "https://graph.facebook.com/v18.0"


def verify_whatsapp_credentials(
    phone_number_id: str,
    access_token: str,
) -> Tuple[bool, str, Optional[str]]:
    """
    Verify WhatsApp credentials by calling Meta Graph API.
    GET https://graph.facebook.com/v18.0/{phone_number_id}

    Returns:
        (success, message, display_phone_number)
        - success: True if credentials are valid
        - message: Human-readable status / error message
        - display_phone_number: The verified phone number (e.g. "+1 555 651 1855") or None
    """
    url = f"{GRAPH_API_BASE}/{phone_number_id}"
    headers = {"Authorization": f"Bearer {access_token}"}
    try:
        with httpx.Client(timeout=15.0) as client:
            r = client.get(url, headers=headers)

        if r.status_code == 200:
            data = r.json()
            display = data.get("display_phone_number", "")
            name = data.get("verified_name", "")
            logger.info(
                f"WhatsApp credentials verified ✅ — "
                f"phone={display}, name={name}, id={phone_number_id}"
            )
            return True, "WhatsApp connected ✅", display

        # Parse Meta error response
        error_data = {}
        try:
            error_data = r.json().get("error", {})
        except Exception:
            pass

        error_code = error_data.get("code", 0)
        error_subcode = error_data.get("error_subcode", 0)
        error_msg = error_data.get("message", "")

        logger.warning(
            f"WhatsApp credential verification failed — "
            f"status={r.status_code}, code={error_code}, "
            f"subcode={error_subcode}, msg={error_msg[:200]}"
        )

        # Map common Meta API errors to user-friendly messages
        if r.status_code == 401 or error_code == 190:
            return False, "Invalid Access Token. Please check your credentials.", None
        if error_code == 100 and error_subcode == 33:
            return False, "Phone Number ID not found. Please verify the ID in Meta Developer Portal.", None
        if error_code == 100:
            return False, "Phone Number ID not found. Please verify the ID in Meta Developer Portal.", None
        if error_code == 10:
            return False, "Insufficient permissions. Make sure the token has whatsapp_business_messaging permission.", None

        return False, f"WhatsApp API error: {error_msg or f'HTTP {r.status_code}'}", None

    except httpx.ConnectError:
        logger.error("WhatsApp verification — connection error")
        return False, "Could not connect to WhatsApp. Please try again.", None
    except httpx.TimeoutException:
        logger.error("WhatsApp verification — timeout")
        return False, "Connection to WhatsApp timed out. Please try again.", None
    except Exception as e:
        logger.error(f"WhatsApp verification exception: {e}")
        return False, "Could not connect to WhatsApp. Please try again.", None


def send_whatsapp_message(
    to_number: str,
    message_body: str,
    phone_number_id: str,
    access_token: str,
) -> bool:
    """
    Send a WhatsApp text message to a customer via Meta Graph API.
    Returns True on success, False on any error.
    """
    url = f"{GRAPH_API_BASE}/{phone_number_id}/messages"
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json",
    }
    payload = {
        "messaging_product": "whatsapp",
        "recipient_type": "individual",
        "to": to_number,
        "type": "text",
        "text": {
            "preview_url": False,
            "body": message_body[:4096],   # WhatsApp text message limit
        },
    }
    try:
        with httpx.Client(timeout=15.0) as client:
            r = client.post(url, json=payload, headers=headers)
        if r.status_code == 200:
            data   = r.json()
            wa_id  = data.get("messages", [{}])[0].get("id", "")
            logger.info(f"WhatsApp sent to {to_number}: wa_id={wa_id}")
            return True
        else:
            logger.error(f"WhatsApp API error {r.status_code}: {r.text[:300]}")
            return False
    except Exception as e:
        logger.error(f"WhatsApp send exception → {to_number}: {e}")
        return False

