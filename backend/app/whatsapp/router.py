"""
WhatsApp Business API Router — Royaa

Endpoints:
  GET  /api/whatsapp/webhook        Meta webhook verification
  POST /api/whatsapp/webhook        Incoming message handler (AI pipeline)
  GET  /api/whatsapp/status         Connection status for this company
  POST /api/whatsapp/connect        Save credentials (Phone Number ID + Token)
  DELETE /api/whatsapp/disconnect   Remove WhatsApp connection
  GET  /api/whatsapp/messages       Paginated WhatsApp inbox
  GET  /api/whatsapp/messages/{id}  Single message + reply
  PATCH /api/whatsapp/messages/{id}/reply    Update reply body
  POST /api/whatsapp/messages/{id}/send      Send reply
  POST /api/whatsapp/messages/{id}/regenerate Regenerate AI reply
  POST /api/whatsapp/messages/{id}/escalate  Escalate to human
  DELETE /api/whatsapp/messages/{id}         Delete message
"""
from fastapi import APIRouter, Depends, Request, HTTPException, Query, Body
from fastapi.responses import PlainTextResponse
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import Optional
from datetime import datetime
import logging

from app.database import get_db
from app.models import Company, Notification, WhatsAppMessage, WhatsAppReply
from app.auth.middleware import get_current_company
from app.utils.encryption import encrypt, decrypt
from app.utils.language import detect_language
from app.services.ai_service import generate_reply
from app.whatsapp.service import send_whatsapp_message, verify_whatsapp_credentials
from app.config import settings

router = APIRouter(prefix="/api/whatsapp", tags=["whatsapp"])
logger = logging.getLogger(__name__)

PAID_PLANS = ("trial", "starter", "growth", "business")


# ── Pydantic schemas ──────────────────────────────────────────────────────────
class ConnectRequest(BaseModel):
    phone_number_id: str
    access_token: str
    display_number: Optional[str] = None   # e.g. +966501234567 for display only


class ReplyBody(BaseModel):
    reply_body: str


class RegenerateRequest(BaseModel):
    language: Optional[str] = None


# ── Webhook verification ──────────────────────────────────────────────────────
@router.get("/webhook")
def verify_webhook(request: Request):
    """Meta calls GET to verify the webhook. Must echo hub.challenge."""
    params    = dict(request.query_params)
    mode      = params.get("hub.mode")
    token     = params.get("hub.verify_token")
    challenge = params.get("hub.challenge")
    logger.info(f"Webhook verify request — mode={mode}, token={token!r}, challenge={challenge!r}")
    if mode == "subscribe" and token == settings.WHATSAPP_VERIFY_TOKEN:
        logger.info("WhatsApp webhook verified ✅")
        return PlainTextResponse(content=challenge)
    logger.warning(f"Webhook verification FAILED — got token: '{token}', expected: '{settings.WHATSAPP_VERIFY_TOKEN}'")
    raise HTTPException(status_code=403, detail="Webhook verification failed")


# ── Incoming message handler ──────────────────────────────────────────────────
@router.post("/webhook")
async def receive_webhook(request: Request, db: Session = Depends(get_db)):
    """Receive incoming WhatsApp messages. Always return 200 so Meta won't retry."""
    try:
        body = await request.json()
    except Exception:
        logger.warning("Webhook POST — failed to parse JSON body")
        return {"status": "ok"}

    logger.info(f"WhatsApp webhook POST received — keys: {list(body.keys())}")

    try:
        for entry in body.get("entry", []):
            for change in entry.get("changes", []):
                value           = change.get("value", {})
                phone_number_id = value.get("metadata", {}).get("phone_number_id")
                messages        = value.get("messages", [])
                statuses        = value.get("statuses", [])

                # Handle status updates (delivered, read, sent) — just log them
                if statuses:
                    for st in statuses:
                        logger.info(f"WA status update: {st.get('status')} for msg {st.get('id', '?')}")
                    continue

                if not phone_number_id:
                    logger.warning(f"Webhook entry missing phone_number_id — value keys: {list(value.keys())}")
                    continue

                if not messages:
                    logger.info(f"Webhook entry for {phone_number_id} — no messages (field: {change.get('field', '?')})")
                    continue

                logger.info(f"Processing {len(messages)} message(s) for phone_number_id={phone_number_id}")

                # Route to the company that owns this phone number
                company = db.query(Company).filter(
                    Company.whatsapp_phone_number_id == phone_number_id,
                    Company.whatsapp_connected == True,
                    Company.is_active == True,
                ).first()

                if not company:
                    # Log all registered phone numbers to help debug
                    all_wa = db.query(Company.id, Company.name, Company.whatsapp_phone_number_id).filter(
                        Company.whatsapp_connected == True,
                    ).all()
                    registered = [(c.name, c.whatsapp_phone_number_id) for c in all_wa]
                    logger.warning(
                        f"No company for phone_number_id={phone_number_id}. "
                        f"Registered WA companies: {registered}"
                    )
                    continue

                if company.plan not in PAID_PLANS:
                    logger.info(f"[{company.name}] WhatsApp not available on plan: {company.plan}")
                    continue

                if company.trial_expired:
                    logger.info(f"[{company.name}] Trial expired — skipping WA")
                    continue

                for msg in messages:
                    if msg.get("type") != "text":
                        logger.info(f"[{company.name}] Skipping non-text message type: {msg.get('type')}")
                        continue   # Only handle text messages

                    wa_id       = msg.get("id")
                    from_number = msg.get("from")
                    text_body   = msg.get("text", {}).get("body", "")

                    if not wa_id or not from_number or not text_body:
                        logger.warning(f"[{company.name}] Incomplete message — id={wa_id}, from={from_number}, body_len={len(text_body)}")
                        continue

                    # Dedup — never process the same message twice
                    if db.query(WhatsAppMessage).filter(
                        WhatsAppMessage.wa_message_id == wa_id,
                        WhatsAppMessage.company_id    == company.id,
                    ).first():
                        logger.info(f"[{company.name}] Skipping duplicate message: {wa_id}")
                        continue

                    logger.info(f"[{company.name}] New WA from {from_number}: {text_body[:80]}")

                    language = detect_language(text_body)

                    # AI pipeline (reuse same function as email)
                    try:
                        result = generate_reply(
                            subject="WhatsApp Message",
                            body=text_body,
                            language=language,
                            company=company,
                            db=db,
                        )
                    except Exception as e:
                        logger.error(f"[{company.name}] AI error for WA: {e}", exc_info=True)
                        result = {"reply": "", "confidence": 0, "category": "General Inquiry"}

                    confidence = result["confidence"]
                    category   = result["category"]
                    reply_text = result["reply"]

                    threshold = company.auto_send_threshold or 80
                    if confidence >= threshold:
                        msg_status = "auto_replied"
                    elif confidence >= 40:
                        msg_status = "pending_review"
                    else:
                        msg_status = "escalated"

                    # Save message
                    wa_msg = WhatsAppMessage(
                        company_id    = company.id,
                        wa_message_id = wa_id,
                        from_number   = from_number,
                        body          = text_body,
                        language      = language,
                        category      = category,
                        confidence    = confidence,
                        status        = msg_status,
                        received_at   = datetime.utcnow(),
                    )
                    db.add(wa_msg)
                    db.flush()

                    company.emails_used_this_month = (company.emails_used_this_month or 0) + 1

                    # Auto-send reply if confidence is high enough
                    sent = False
                    if msg_status == "auto_replied" and reply_text:
                        try:
                            token = decrypt(company.whatsapp_token_encrypted)
                        except Exception:
                            token = ""
                        if token:
                            sent = send_whatsapp_message(
                                to_number       = from_number,
                                message_body    = reply_text,
                                phone_number_id = phone_number_id,
                                access_token    = token,
                            )
                        if not sent:
                            wa_msg.status = "failed"

                    # Save reply draft
                    db.add(WhatsAppReply(
                        message_id = wa_msg.id,
                        company_id = company.id,
                        reply_body = reply_text,
                        sent_at    = datetime.utcnow() if sent else None,
                        status     = "sent" if sent else "draft",
                    ))

                    if msg_status in ("pending_review", "escalated"):
                        db.add(Notification(
                            company_id = company.id,
                            message    = f"New WhatsApp from +{from_number} needs review (confidence: {confidence}%)",
                            type       = "warning",
                        ))

                    db.commit()
                    logger.info(f"[{company.name}] WA saved ✅ → {wa_msg.status} ({confidence}%)")

    except Exception as e:
        logger.error(f"Webhook error: {e}", exc_info=True)

    return {"status": "ok"}   # Always 200


# ── Webhook diagnostics (remove in production when stable) ────────────────────
@router.get("/webhook/diagnose")
def diagnose_webhook(db: Session = Depends(get_db)):
    """
    Public diagnostic endpoint to check webhook readiness.
    Call from browser: https://royaa.site/api/whatsapp/webhook/diagnose
    """
    # Check all companies with WhatsApp connected
    companies = db.query(Company).filter(
        Company.whatsapp_connected == True,
    ).all()

    registered = []
    for c in companies:
        registered.append({
            "company_name": c.name,
            "phone_number_id": c.whatsapp_phone_number_id,
            "plan": c.plan,
            "is_active": c.is_active,
            "trial_expired": c.trial_expired,
            "plan_allowed": c.plan in PAID_PLANS,
            "has_token": bool(c.whatsapp_token_encrypted),
        })

    return {
        "webhook_url": "https://royaa.site/api/whatsapp/webhook",
        "verify_token": settings.WHATSAPP_VERIFY_TOKEN,
        "registered_companies": registered,
        "total_wa_messages_in_db": db.query(WhatsAppMessage).count(),
        "checklist": {
            "1_webhook_url_set": "Go to Meta Developer Portal → WhatsApp → Configuration → Webhook URL → set to: https://royaa.site/api/whatsapp/webhook",
            "2_verify_token_set": f"Set Verify Token to: {settings.WHATSAPP_VERIFY_TOKEN}",
            "3_click_verify": "Click 'Verify and Save' — Meta will send GET with hub.challenge",
            "4_subscribe_messages": "Under Webhook Fields → check 'messages' → click Subscribe",
            "5_phone_linked": "Make sure the phone number is added to the WhatsApp app in Meta",
            "6_test_number_registered": "For test mode: the sender number must be registered as a test number in Meta",
        },
    }


@router.post("/webhook/simulate")
def simulate_webhook(db: Session = Depends(get_db)):
    """
    Simulate a Meta webhook POST to test the full pipeline.
    This creates a fake message payload and processes it through the real handler.
    Call via: curl -X POST https://royaa.site/api/whatsapp/webhook/simulate
    """
    # Find first connected company
    company = db.query(Company).filter(
        Company.whatsapp_connected == True,
        Company.is_active == True,
    ).first()

    if not company:
        return {
            "error": "No company with WhatsApp connected found",
            "fix": "Go to Settings → Connect WhatsApp with valid credentials",
        }

    phone_id = company.whatsapp_phone_number_id
    if not phone_id:
        return {"error": "Company has no phone_number_id stored"}

    # Check plan
    if company.plan not in PAID_PLANS:
        return {
            "error": f"Company plan '{company.plan}' is not in PAID_PLANS {PAID_PLANS}",
            "fix": "Change company plan to one of: trial, starter, growth, business",
        }

    if company.trial_expired:
        return {"error": "Company trial has expired"}

    import uuid
    fake_wa_id = f"wamid.simulate_{uuid.uuid4().hex[:12]}"

    # Process directly (same logic as webhook handler)
    from_number = "15556511855"
    text_body = "هذه رسالة اختبار من نظام التشخيص — This is a diagnostic test message from Royaa"

    language = detect_language(text_body)

    try:
        result = generate_reply(
            subject="WhatsApp Message",
            body=text_body,
            language=language,
            company=company,
            db=db,
        )
    except Exception as e:
        result = {"reply": f"[AI error: {e}]", "confidence": 0, "category": "General Inquiry"}

    confidence = result["confidence"]
    category = result["category"]
    reply_text = result["reply"]

    wa_msg = WhatsAppMessage(
        company_id=company.id,
        wa_message_id=fake_wa_id,
        from_number=from_number,
        body=text_body,
        language=language,
        category=category,
        confidence=confidence,
        status="pending_review",
        received_at=datetime.utcnow(),
    )
    db.add(wa_msg)
    db.flush()

    db.add(WhatsAppReply(
        message_id=wa_msg.id,
        company_id=company.id,
        reply_body=reply_text,
        status="draft",
    ))
    db.commit()

    logger.info(f"[SIMULATE] Test message saved for {company.name} — id={wa_msg.id}")

    return {
        "status": "success",
        "message": "Test message saved to database — check your Inbox → WhatsApp tab",
        "company": company.name,
        "phone_number_id": phone_id,
        "wa_message_id": fake_wa_id,
        "msg_id": wa_msg.id,
        "ai_reply_preview": reply_text[:200] if reply_text else "(empty)",
        "confidence": confidence,
    }


# ── Connection management ─────────────────────────────────────────────────────
@router.get("/status")
def wa_status(company: Company = Depends(get_current_company)):
    return {
        "connected":       company.whatsapp_connected or False,
        "display_number":  company.whatsapp_display_number or "",
        "phone_number_id": company.whatsapp_phone_number_id or "",
        "plan_allowed":    company.plan in PAID_PLANS,
    }


@router.post("/connect")
def connect_whatsapp(
    req: ConnectRequest,
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    if company.plan not in PAID_PLANS:
        raise HTTPException(status_code=403, detail="WhatsApp requires Starter, Growth or Business plan.")

    phone_id = req.phone_number_id.strip()
    token    = req.access_token.strip()

    if not phone_id or not token:
        raise HTTPException(status_code=400, detail="Phone Number ID and Access Token are required.")

    # Verify credentials with Meta Graph API before saving
    ok, message, display_number = verify_whatsapp_credentials(phone_id, token)
    if not ok:
        raise HTTPException(status_code=400, detail=message)

    # Credentials verified — save to database
    company.whatsapp_phone_number_id = phone_id
    company.whatsapp_token_encrypted = encrypt(token)
    company.whatsapp_display_number  = display_number or (req.display_number or "").strip()
    company.whatsapp_connected       = True
    db.commit()
    logger.info(f"[{company.name}] WhatsApp connected — phone={display_number}, id={phone_id}")
    return {"message": message, "display_number": display_number}


@router.delete("/disconnect")
def disconnect_whatsapp(
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    company.whatsapp_phone_number_id = None
    company.whatsapp_token_encrypted = None
    company.whatsapp_display_number  = None
    company.whatsapp_connected       = False
    db.commit()
    return {"message": "WhatsApp disconnected"}


# ── Messages CRUD ─────────────────────────────────────────────────────────────
def _msg_dict(m: WhatsAppMessage) -> dict:
    return {
        "id":          m.id,
        "from_number": m.from_number,
        "body":        m.body,
        "language":    m.language,
        "category":    m.category,
        "confidence":  m.confidence,
        "status":      m.status,
        "received_at": m.received_at.isoformat() if m.received_at else None,
    }


@router.get("/messages")
def list_wa_messages(
    page:    int = Query(1, ge=1),
    status:  str = Query(""),
    search:  str = Query(""),
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    PER_PAGE = 20
    q = db.query(WhatsAppMessage).filter(WhatsAppMessage.company_id == company.id)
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
    try:
        token = decrypt(company.whatsapp_token_encrypted)
    except Exception:
        raise HTTPException(status_code=400, detail="WhatsApp not connected")
    sent = send_whatsapp_message(
        to_number=msg.from_number,
        message_body=reply.reply_body,
        phone_number_id=company.whatsapp_phone_number_id,
        access_token=token,
    )
    if not sent:
        raise HTTPException(status_code=500, detail="Failed to send WhatsApp message")
    msg.status   = "sent"
    reply.status = "sent"
    reply.sent_at = datetime.utcnow()
    db.commit()
    return {"message": "Reply sent ✅"}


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
    result   = generate_reply("WhatsApp Message", msg.body, language, company=company, db=db)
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
