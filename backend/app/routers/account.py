"""
Account endpoints used across the app: the summary behind the plan/usage banners and the setup
checklist, the "Try the AI" box, password change and account deletion.
"""
from __future__ import annotations

import logging
import time
from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth.jwt import hash_password, verify_password
from app.auth.middleware import get_current_company
from app.database import get_db
from app.models import Company, Email, KnowledgeBase, WhatsAppMessage
from app.services import system_emails as mail

router = APIRouter(prefix="/api/account", tags=["account"])
logger = logging.getLogger(__name__)

TRY_LIMIT_PER_DAY = 20
_tries: dict[str, list[float]] = defaultdict(list)
SENT_STATES = ("auto_replied", "sent", "approved", "replied")


def _summary(company: Company, db: Session) -> dict:
    from app.payments.router import PLANS, _subscription_state
    limit, used = company.emails_limit or 0, company.emails_used_this_month or 0
    has_kb = db.query(KnowledgeBase.id).filter(KnowledgeBase.company_id == company.id).first() is not None
    replied = (db.query(Email.id).filter(Email.company_id == company.id, Email.status.in_(SENT_STATES)).first() is not None
               or db.query(WhatsAppMessage.id).filter(WhatsAppMessage.company_id == company.id,
                                                      WhatsAppMessage.status.in_(SENT_STATES)).first() is not None)
    channels = {
        "email": {"connected": bool(company.email_connected), "status": company.email_status,
                  "error": company.email_last_error, "provider": company.oauth_provider, "address": company.imap_user},
        "whatsapp": {"connected": bool(company.whatsapp_connected)},
        "messenger": {"connected": bool(company.meta_page_id)},
        "instagram": {"connected": bool(company.instagram_account_id)},
    }
    any_channel = any(c["connected"] for c in channels.values())
    steps = [
        {"id": "channel", "done": any_channel},
        {"id": "knowledge", "done": has_kb},
        {"id": "try", "done": mail.was_sent(company, "tried_ai") or replied},
        {"id": "reply", "done": replied},
    ]
    return {
        "plan": company.plan,
        "plan_name": PLANS.get(company.plan, {}).get("name", company.plan),
        "trial_days_left": company.trial_days_left,
        "trial_ends_at": company.trial_ends_at.isoformat() if company.plan == "trial" and company.trial_ends_at else None,
        "usage": {"used": used, "limit": limit, "pct": round(used / limit * 100) if limit else 0},
        "channels": channels,
        "live": any_channel and company.email_status != "error",
        "subscription": _subscription_state(company),
        "checklist": {"steps": steps, "done": sum(s["done"] for s in steps), "total": len(steps)},
    }


@router.get("/summary")
def account_summary(company: Company = Depends(get_current_company), db: Session = Depends(get_db)):
    return _summary(company, db)


class TryRequest(BaseModel):
    message: str = Field(min_length=2, max_length=2000)
    channel: str = "email"


@router.post("/try-ai")
def try_ai(req: TryRequest, company: Company = Depends(get_current_company), db: Session = Depends(get_db)):
    """Draft a reply to a sample customer message from the company's own knowledge. Nothing is sent."""
    from app.services.ai_service import generate_reply
    from app.utils.language import detect_language

    now = time.time()
    recent = [t for t in _tries[company.id] if now - t < 86400]
    if len(recent) >= TRY_LIMIT_PER_DAY:
        raise HTTPException(status_code=429, detail=f"You've tried the AI {TRY_LIMIT_PER_DAY} times today. Try again tomorrow.")
    recent.append(now)
    _tries[company.id] = recent

    channel = req.channel if req.channel in ("email", "whatsapp", "messenger", "instagram") else "email"
    language = detect_language(req.message)
    result = generate_reply("Customer question", req.message, language, company=company, db=db, channel=channel)
    if result.get("ai_error"):
        raise HTTPException(status_code=503, detail="The AI is busy right now. Please try again in a minute.")

    if not mail.was_sent(company, "tried_ai"):
        mail.mark_sent(company, "tried_ai")
        db.commit()
    from app.services.ai_service import decide_status
    status = decide_status(result.get("confidence", 0), company.auto_send_threshold)
    return {
        "reply": result.get("reply", ""),
        "language": language,
        "would_send": status == "auto_replied",
        "review_reason": result.get("review_reason") if status != "auto_replied" else None,
        "uses_knowledge": bool(db.query(KnowledgeBase.id).filter(KnowledgeBase.company_id == company.id).first()),
        "left_today": TRY_LIMIT_PER_DAY - len(recent),
    }


class PasswordChange(BaseModel):
    current_password: str = ""
    new_password: str = Field(min_length=8, max_length=128)


@router.post("/change-password")
def change_password(req: PasswordChange, company: Company = Depends(get_current_company), db: Session = Depends(get_db)):
    social_only = bool(company.google_id or company.microsoft_id) and not req.current_password
    if not social_only and not verify_password(req.current_password or "", company.password_hash or ""):
        raise HTTPException(status_code=400, detail="Your current password is incorrect.")
    company.password_hash = hash_password(req.new_password)
    db.commit()
    return {"message": "Password updated."}


class DeleteRequest(BaseModel):
    confirm_email: str


@router.delete("")
def delete_account(req: DeleteRequest, company: Company = Depends(get_current_company), db: Session = Depends(get_db)):
    """Permanently delete the account and its data, after stopping any subscription."""
    if req.confirm_email.strip().lower() != (company.email or "").lower():
        raise HTTPException(status_code=400, detail="Type your account email exactly to confirm.")
    from app.payments.router import cancel_billing_now
    cancel_billing_now(company)
    logger.info(f"Account deleted by owner: {company.name} ({company.id})")
    db.delete(company)
    db.commit()
    return {"message": "Your account and data were deleted."}
