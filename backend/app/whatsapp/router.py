"""
Messaging channels router — Royaa (WhatsApp, Facebook Messenger, Instagram Direct)

Webhook (one URL for all three Meta products):
  GET  /api/whatsapp/webhook                 Meta verification (hub.challenge)
  POST /api/whatsapp/webhook                 Incoming messages → AI pipeline

Connections:
  GET    /api/whatsapp/setup                 What this server supports + connection state
  POST   /api/whatsapp/embedded-signup       One-click WhatsApp (Embedded Signup v4)
  POST   /api/whatsapp/connect               Manual WhatsApp (Phone Number ID + token)
  DELETE /api/whatsapp/disconnect
  POST   /api/whatsapp/pages                 Facebook Login code → list Pages
  POST   /api/whatsapp/pages/select          Connect one Page (Messenger + its Instagram)
  DELETE /api/whatsapp/pages

Inbox: /api/whatsapp/messages[...]  (all chat channels)
"""
import hmac
import json
import time
from datetime import datetime
from typing import Callable, Optional
import logging

from fastapi import APIRouter, Depends, Request, HTTPException, Query
from fastapi.responses import PlainTextResponse
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field

from app.database import get_db
from app.models import Company, Notification, WhatsAppMessage, WhatsAppReply
from app.auth.middleware import get_current_company
from app.utils.encryption import encrypt, decrypt
from app.utils.language import detect_language
from app.services.ai_service import generate_reply, decide_status
from app.whatsapp import service as meta
from app.config import settings

router = APIRouter(prefix="/api/whatsapp", tags=["channels"])
logger = logging.getLogger(__name__)

PAID_PLANS = ("trial", "starter", "growth", "business")
SOCIAL_PLANS = ("trial", "growth", "business")   # Messenger + Instagram: Pro and Business
CHANNEL_LABEL = {"whatsapp": "WhatsApp", "messenger": "Messenger", "instagram": "Instagram"}


# ── Schemas ───────────────────────────────────────────────────────────────────
class ConnectRequest(BaseModel):
    phone_number_id: str
    access_token: str
    display_number: Optional[str] = None


class EmbeddedSignupRequest(BaseModel):
    code: str
    phone_number_id: str
    waba_id: str
    pin: str = Field(pattern=r"^\d{6}$")


class CodeRequest(BaseModel):
    code: str


class PageSelectRequest(BaseModel):
    page_id: str


class ReplyBody(BaseModel):
    reply_body: str


class RegenerateRequest(BaseModel):
    language: Optional[str] = None


def _public_base(request: Request) -> str:
    return (settings.OAUTH_REDIRECT_BASE or str(request.base_url)).rstrip("/")


def _token(enc: Optional[str]) -> str:
    try:
        return decrypt(enc) if enc else ""
    except Exception:
        return ""


def _require_plan(company: Company, plans: tuple, what: str) -> None:
    if company.plan not in plans or not company.is_active:
        need = "Starter, Pro or Business" if plans == PAID_PLANS else "Pro or Business"
        raise HTTPException(status_code=403, detail=f"{what} needs the {need} plan.")


# ── Webhook ───────────────────────────────────────────────────────────────────
@router.get("/webhook")
def verify_webhook(request: Request):
    """Meta calls GET to verify the webhook and expects hub.challenge echoed back."""
    p = request.query_params
    expected = settings.WHATSAPP_VERIFY_TOKEN
    token = p.get("hub.verify_token") or ""
    # Constant-time compare, and never accept an empty token when none is configured
    if p.get("hub.mode") == "subscribe" and expected and token and hmac.compare_digest(token.encode(), expected.encode()):
        return PlainTextResponse(content=p.get("hub.challenge", ""))
    logger.warning("Webhook verification failed (mode=%s)", p.get("hub.mode"))
    raise HTTPException(status_code=403, detail="Webhook verification failed")


def _process_incoming(db: Session, company: Company, channel: str, external_id: str,
                      sender: str, text: str, send: Callable[[str], bool]) -> None:
    """Shared AI pipeline for every chat channel. Caller commits."""
    if db.query(WhatsAppMessage.id).filter(
        WhatsAppMessage.company_id == company.id, WhatsAppMessage.wa_message_id == external_id,
    ).first():
        return
    if (company.emails_used_this_month or 0) >= (company.emails_limit or 0):
        logger.info(f"[{company.name}] monthly message limit reached; {channel} message stored for review")
        result = {"reply": "", "confidence": 0, "category": "General Inquiry",
                  "review_reason": "Monthly message limit reached. Upgrade to keep auto-replying"}
    else:
        language = detect_language(text)
        result = generate_reply(CHANNEL_LABEL[channel] + " Message", text, language,
                                company=company, db=db, channel=channel)
        company.emails_used_this_month = (company.emails_used_this_month or 0) + 1

    language = detect_language(text)
    status = "pending_review" if result.get("ai_error") or not result["reply"] \
        else decide_status(result["confidence"], company.auto_send_threshold)

    msg = WhatsAppMessage(
        company_id=company.id, wa_message_id=external_id, channel=channel,
        from_number=sender, body=text, language=language,
        category=result["category"], confidence=result["confidence"],
        review_reason=result.get("review_reason") or None,
        status=status, received_at=datetime.utcnow(),
    )
    db.add(msg)
    db.flush()

    sent = False
    if status == "auto_replied":
        sent = send(result["reply"])
        if not sent:
            msg.status = "failed"
    db.add(WhatsAppReply(message_id=msg.id, company_id=company.id, reply_body=result["reply"],
                         sent_at=datetime.utcnow() if sent else None, status="sent" if sent else "draft"))
    if msg.status in ("pending_review", "escalated", "failed"):
        db.add(Notification(company_id=company.id, type="warning",
                            message=f"New {CHANNEL_LABEL[channel]} message needs your review"))


def _eligible(company: Optional[Company], plans: tuple) -> bool:
    return bool(company and company.is_active and company.plan in plans and not company.trial_expired)


def _handle_whatsapp(db: Session, entry: dict) -> None:
    for change in entry.get("changes", []):
        value = change.get("value", {})
        phone_id = value.get("metadata", {}).get("phone_number_id")
        if not phone_id or not value.get("messages"):
            continue
        company = db.query(Company).filter(
            Company.whatsapp_phone_number_id == phone_id, Company.whatsapp_connected == True,
        ).first()
        if not _eligible(company, PAID_PLANS):
            continue
        token = _token(company.whatsapp_token_encrypted)
        for m in value["messages"]:
            text = (m.get("text") or {}).get("body", "")
            if m.get("type") != "text" or not text or not m.get("id") or not m.get("from"):
                continue
            to = m["from"]
            _process_incoming(db, company, "whatsapp", m["id"], to, text,
                              lambda reply, to=to: bool(token) and meta.send_whatsapp_message(to, reply, phone_id, token))
            db.commit()


def _handle_page(db: Session, entry: dict, channel: str) -> None:
    owner_id = entry.get("id")
    col = Company.meta_page_id if channel == "messenger" else Company.instagram_account_id
    company = db.query(Company).filter(col == owner_id).first()
    if not _eligible(company, SOCIAL_PLANS):
        return
    token = _token(company.meta_page_token_encrypted)
    limit = 2000 if channel == "messenger" else 1000
    for ev in entry.get("messaging", []):
        message = ev.get("message") or {}
        sender = (ev.get("sender") or {}).get("id")
        text = message.get("text", "")
        if message.get("is_echo") or not text or not sender or sender == owner_id or not message.get("mid"):
            continue
        _process_incoming(db, company, channel, message["mid"], sender, text,
                          lambda reply, s=sender: bool(token) and meta.send_page_message(company.meta_page_id, token, s, reply, limit))
        db.commit()


@router.post("/webhook")
async def receive_webhook(request: Request, db: Session = Depends(get_db)):
    """All Meta messaging webhooks. Always answers 200 so Meta does not retry."""
    raw = await request.body()
    if not meta.signature_ok(raw, request.headers.get("x-hub-signature-256")):
        logger.warning("Webhook rejected: bad X-Hub-Signature-256")
        return {"status": "ok"}
    try:
        body = json.loads(raw or b"{}")
    except ValueError:
        return {"status": "ok"}
    obj = body.get("object")
    for entry in body.get("entry", []):
        try:
            if obj == "whatsapp_business_account":
                _handle_whatsapp(db, entry)
            elif obj == "page":
                _handle_page(db, entry, "messenger")
            elif obj == "instagram":
                _handle_page(db, entry, "instagram")
        except Exception as e:
            db.rollback()
            logger.error(f"Webhook {obj} entry failed: {e}", exc_info=True)
    return {"status": "ok"}


# ── Connection state ──────────────────────────────────────────────────────────
@router.get("/setup")
def channel_setup(request: Request, company: Company = Depends(get_current_company)):
    paid = company.plan in PAID_PLANS and company.is_active
    social = company.plan in SOCIAL_PLANS and company.is_active
    return {
        "plan_allowed": paid,
        "social_allowed": social,
        "meta_app_id": settings.META_APP_ID if meta.meta_app_ready() else "",
        "graph_version": settings.META_GRAPH_VERSION,
        "embedded_signup": bool(meta.meta_app_ready() and settings.META_ES_CONFIG_ID),
        "es_config_id": settings.META_ES_CONFIG_ID,
        "pages_login": meta.meta_app_ready(),
        "pages_config_id": settings.META_PAGES_CONFIG_ID,
        # Manual setup needs these in the customer's own Meta app.
        "webhook_url": _public_base(request) + "/api/whatsapp/webhook" if paid else "",
        "verify_token": settings.WHATSAPP_VERIFY_TOKEN if paid else "",
        "whatsapp": {"connected": bool(company.whatsapp_connected),
                     "display_number": company.whatsapp_display_number or ""},
        "messenger": {"connected": bool(company.meta_page_id), "page_name": company.meta_page_name or ""},
        "instagram": {"connected": bool(company.instagram_account_id),
                      "username": company.instagram_username or ""},
    }


@router.get("/status")
def wa_status(company: Company = Depends(get_current_company)):
    return {
        "connected": bool(company.whatsapp_connected),
        "display_number": company.whatsapp_display_number or "",
        "plan_allowed": company.plan in PAID_PLANS,
    }


# ── WhatsApp connections ──────────────────────────────────────────────────────
def _save_whatsapp(db: Session, company: Company, phone_id: str, token: str, display: str,
                   waba_id: Optional[str] = None) -> None:
    taken = db.query(Company.id).filter(Company.whatsapp_phone_number_id == phone_id,
                                        Company.id != company.id, Company.whatsapp_connected == True).first()
    if taken:
        raise HTTPException(status_code=409, detail="This WhatsApp number is already connected to another Royaa account.")
    company.whatsapp_phone_number_id = phone_id
    company.whatsapp_token_encrypted = encrypt(token)
    company.whatsapp_display_number = display
    company.whatsapp_waba_id = waba_id
    company.whatsapp_connected = True
    db.commit()


@router.post("/embedded-signup")
def embedded_signup(req: EmbeddedSignupRequest, company: Company = Depends(get_current_company),
                    db: Session = Depends(get_db)):
    _require_plan(company, PAID_PLANS, "WhatsApp")
    try:
        token, display = meta.onboard_whatsapp(req.code, req.phone_number_id.strip(), req.waba_id.strip(), req.pin)
    except meta.MetaError as e:
        raise HTTPException(status_code=400, detail=str(e))
    _save_whatsapp(db, company, req.phone_number_id.strip(), token, display, req.waba_id.strip())
    logger.info(f"[{company.name}] WhatsApp connected via Embedded Signup")
    return {"message": "WhatsApp connected", "display_number": display}


@router.post("/connect")
def connect_whatsapp(req: ConnectRequest, company: Company = Depends(get_current_company),
                     db: Session = Depends(get_db)):
    _require_plan(company, PAID_PLANS, "WhatsApp")
    phone_id, token = req.phone_number_id.strip(), req.access_token.strip()
    if not phone_id or not token:
        raise HTTPException(status_code=400, detail="Phone Number ID and Access Token are required.")
    ok, message, display = meta.verify_whatsapp_credentials(phone_id, token)
    if not ok:
        raise HTTPException(status_code=400, detail=message)
    _save_whatsapp(db, company, phone_id, token, display or (req.display_number or "").strip())
    return {"message": message, "display_number": display}


@router.delete("/disconnect")
def disconnect_whatsapp(company: Company = Depends(get_current_company), db: Session = Depends(get_db)):
    company.whatsapp_phone_number_id = None
    company.whatsapp_token_encrypted = None
    company.whatsapp_display_number = None
    company.whatsapp_waba_id = None
    company.whatsapp_connected = False
    db.commit()
    return {"message": "WhatsApp disconnected"}


# ── Messenger + Instagram (Facebook Page) ─────────────────────────────────────
_pending_pages: dict[str, tuple[float, list[dict]]] = {}   # company_id → (expires, pages); tokens never sent to the browser


@router.post("/pages")
def list_meta_pages(req: CodeRequest, company: Company = Depends(get_current_company)):
    _require_plan(company, SOCIAL_PLANS, "Messenger and Instagram")
    try:
        pages = meta.list_pages(meta.exchange_code(req.code))
    except meta.MetaError as e:
        raise HTTPException(status_code=400, detail=str(e))
    if not pages:
        raise HTTPException(status_code=400, detail="No Facebook Page found. Create a Page or allow Royaa access to it in the Meta window.")
    _pending_pages[company.id] = (time.time() + 600, pages)
    return {"pages": [{"id": p["id"], "name": p["name"], "instagram_username": p["instagram_username"]} for p in pages]}


@router.post("/pages/select")
def select_meta_page(req: PageSelectRequest, company: Company = Depends(get_current_company),
                     db: Session = Depends(get_db)):
    _require_plan(company, SOCIAL_PLANS, "Messenger and Instagram")
    expires, pages = _pending_pages.get(company.id, (0, []))
    page = next((p for p in pages if p["id"] == req.page_id), None)
    if not page or expires < time.time():
        raise HTTPException(status_code=400, detail="Session expired. Click Connect again.")
    taken = db.query(Company.id).filter(Company.meta_page_id == page["id"], Company.id != company.id).first()
    if taken:
        raise HTTPException(status_code=409, detail="This Page is already connected to another Royaa account.")
    try:
        meta.subscribe_page(page["id"], page["token"])
    except meta.MetaError as e:
        raise HTTPException(status_code=400, detail=str(e))
    _pending_pages.pop(company.id, None)
    company.meta_page_id, company.meta_page_name = page["id"], page["name"]
    company.meta_page_token_encrypted = encrypt(page["token"])
    company.instagram_account_id, company.instagram_username = page["instagram_id"], page["instagram_username"]
    db.commit()
    return {"message": "Connected", "page_name": page["name"], "instagram_username": page["instagram_username"]}


@router.delete("/pages")
def disconnect_meta_page(company: Company = Depends(get_current_company), db: Session = Depends(get_db)):
    token = _token(company.meta_page_token_encrypted)
    if company.meta_page_id and token:
        meta.unsubscribe_page(company.meta_page_id, token)
    company.meta_page_id = company.meta_page_name = company.meta_page_token_encrypted = None
    company.instagram_account_id = company.instagram_username = None
    db.commit()
    return {"message": "Messenger and Instagram disconnected"}


# ── Messages CRUD ─────────────────────────────────────────────────────────────
def _msg_dict(m: WhatsAppMessage) -> dict:
    return {
        "id":          m.id,
        "channel":     m.channel or "whatsapp",
        "from_number": m.from_number,
        "body":        m.body,
        "language":    m.language,
        "category":    m.category,
        "confidence":  m.confidence,
        "review_reason": m.review_reason,
        "status":      m.status,
        "received_at": m.received_at.isoformat() if m.received_at else None,
    }


@router.get("/messages")
def list_wa_messages(
    page:    int = Query(1, ge=1),
    status:  str = Query(""),
    search:  str = Query(""),
    channel: str = Query(""),
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    PER_PAGE = 20
    q = db.query(WhatsAppMessage).filter(WhatsAppMessage.company_id == company.id)
    if channel:
        q = q.filter(WhatsAppMessage.channel == channel)
    if status:
        q = q.filter(WhatsAppMessage.status == status)
    if search:
        q = q.filter(
            WhatsAppMessage.body.ilike(f"%{search}%") |
            WhatsAppMessage.from_number.ilike(f"%{search}%")
        )
    total = q.count()
    msgs  = q.order_by(WhatsAppMessage.received_at.desc()) \
             .offset((page - 1) * PER_PAGE).limit(PER_PAGE).all()
    return {
        "messages": [_msg_dict(m) for m in msgs],
        "total":    total,
        "page":     page,
        "pages":    max(1, (total + PER_PAGE - 1) // PER_PAGE),
    }


@router.get("/messages/{msg_id}")
def get_wa_message(
    msg_id:  str,
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    msg = db.query(WhatsAppMessage).filter(
        WhatsAppMessage.id == msg_id,
        WhatsAppMessage.company_id == company.id,
    ).first()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    d = _msg_dict(msg)
    d["replies"] = [
        {"reply_body": r.reply_body, "status": r.status,
         "sent_at": r.sent_at.isoformat() if r.sent_at else None}
        for r in msg.replies
    ]
    return d


@router.patch("/messages/{msg_id}/reply")
def update_wa_reply(
    msg_id:  str,
    req:     ReplyBody,
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    msg = db.query(WhatsAppMessage).filter(
        WhatsAppMessage.id == msg_id, WhatsAppMessage.company_id == company.id,
    ).first()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    reply = msg.replies[-1] if msg.replies else None
    if reply:
        reply.reply_body = req.reply_body
    else:
        db.add(WhatsAppReply(message_id=msg.id, company_id=company.id,
                             reply_body=req.reply_body, status="draft"))
    db.commit()
    return {"message": "Reply updated"}


@router.post("/messages/{msg_id}/send")
def send_wa_reply(
    msg_id:  str,
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    msg = db.query(WhatsAppMessage).filter(
        WhatsAppMessage.id == msg_id, WhatsAppMessage.company_id == company.id,
    ).first()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    reply = msg.replies[-1] if msg.replies else None
    if not reply or not reply.reply_body.strip():
        raise HTTPException(status_code=400, detail="No reply to send")
    channel = msg.channel or "whatsapp"
    if channel == "whatsapp":
        token = _token(company.whatsapp_token_encrypted)
        if not token:
            raise HTTPException(status_code=400, detail="WhatsApp is not connected")
        sent = meta.send_whatsapp_message(msg.from_number, reply.reply_body, company.whatsapp_phone_number_id, token)
    else:
        token = _token(company.meta_page_token_encrypted)
        if not token:
            raise HTTPException(status_code=400, detail=f"{CHANNEL_LABEL[channel]} is not connected")
        sent = meta.send_page_message(company.meta_page_id, token, msg.from_number, reply.reply_body,
                                      2000 if channel == "messenger" else 1000)
    if not sent:
        raise HTTPException(status_code=502, detail=f"{CHANNEL_LABEL[channel]} did not accept the message. "
                            "Meta only allows replies within 24 hours of the customer's last message.")
    msg.status   = "sent"
    reply.status = "sent"
    reply.sent_at = datetime.utcnow()
    db.commit()
    return {"message": "Reply sent"}


@router.post("/messages/{msg_id}/regenerate")
def regenerate_wa_reply(
    msg_id:  str,
    req:     RegenerateRequest,
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    msg = db.query(WhatsAppMessage).filter(
        WhatsAppMessage.id == msg_id, WhatsAppMessage.company_id == company.id,
    ).first()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    language = req.language or msg.language or "ar"
    channel  = msg.channel or "whatsapp"
    result   = generate_reply(CHANNEL_LABEL[channel] + " Message", msg.body, language, company=company, db=db,
                              channel=channel, force_language=bool(req.language))
    if result.get("ai_error"):
        raise HTTPException(status_code=503, detail="AI service is unavailable right now. Please try again shortly.")
    msg.confidence, msg.review_reason = result["confidence"], result.get("review_reason") or None
    reply    = msg.replies[-1] if msg.replies else None
    if reply:
        reply.reply_body = result["reply"]
    else:
        db.add(WhatsAppReply(message_id=msg.id, company_id=company.id,
                             reply_body=result["reply"], status="draft"))
    db.commit()
    return {"reply_body": result["reply"]}


@router.post("/messages/{msg_id}/escalate")
def escalate_wa(
    msg_id:  str,
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    msg = db.query(WhatsAppMessage).filter(
        WhatsAppMessage.id == msg_id, WhatsAppMessage.company_id == company.id,
    ).first()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    msg.status = "escalated"
    db.commit()
    return {"message": "Escalated"}


@router.delete("/messages/{msg_id}")
def delete_wa_message(
    msg_id:  str,
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    msg = db.query(WhatsAppMessage).filter(
        WhatsAppMessage.id == msg_id, WhatsAppMessage.company_id == company.id,
    ).first()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    db.delete(msg)
    db.commit()
    return {"message": "Deleted"}
