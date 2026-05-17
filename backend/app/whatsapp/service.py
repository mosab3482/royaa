"""
WhatsApp Business API Service — Royaa
Sends reply messages via Meta's Cloud API (v18.0).
"""
import httpx
import logging

logger = logging.getLogger(__name__)

GRAPH_API_BASE = "https://graph.facebook.com/v18.0"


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
