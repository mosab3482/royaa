from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import func, desc
from pydantic import BaseModel
from typing import Optional
from app.database import get_db
from app.models import Company, Email, Reply
from app.auth.middleware import get_current_company
from app.services.smtp_service import send_reply as send_smtp_reply
from app.services.ai_service import generate_reply as ai_generate_reply
from app.utils.encryption import decrypt
from datetime import datetime
import logging

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/emails", tags=["emails"])


@router.get("")
def list_emails(
    page: int = Query(1, ge=1),
    per_page: int = Query(20, le=100),
    category: Optional[str] = None,
    status: Optional[str] = None,
    language: Optional[str] = None,
    search: Optional[str] = None,
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    q = db.query(Email).filter(Email.company_id == company.id)

    if category:
        q = q.filter(Email.category == category)
    if status:
        q = q.filter(Email.status == status)
    if language:
        q = q.filter(Email.language == language)
    if search:
        q = q.filter(
            (Email.sender.ilike(f"%{search}%")) | (Email.subject.ilike(f"%{search}%"))
        )

    total = q.count()
    emails = q.order_by(desc(Email.received_at)).offset((page - 1) * per_page).limit(per_page).all()

    return {
        "total": total,
        "page": page,
        "per_page": per_page,
        "pages": (total + per_page - 1) // per_page,
        "emails": [
            {
                "id": e.id,
                "sender": e.sender,
                "subject": e.subject,
                "category": e.category,
                "language": e.language,
                "status": e.status,
                "confidence": e.confidence,
                "received_at": e.received_at.isoformat(),
            }
            for e in emails
        ],
    }


@router.get("/{email_id}")
def get_email(
    email_id: str,
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    em = db.query(Email).filter(Email.id == email_id, Email.company_id == company.id).first()
    if not em:
        raise HTTPException(status_code=404, detail="Email not found")

    replies = db.query(Reply).filter(Reply.email_id == em.id).all()

    return {
        "id": em.id,
        "sender": em.sender,
        "subject": em.subject,
        "body": em.body,
        "category": em.category,
        "language": em.language,
        "confidence": em.confidence,
        "review_reason": em.review_reason,
        "status": em.status,
        "received_at": em.received_at.isoformat(),
        "replies": [
            {
                "id": r.id,
                "reply_body": r.reply_body,
                "status": r.status,
                "sent_at": r.sent_at.isoformat() if r.sent_at else None,
            }
            for r in replies
        ],
    }


class ReplyUpdate(BaseModel):
    reply_body: str


@router.patch("/{email_id}/reply")
def update_reply(
    email_id: str,
    req: ReplyUpdate,
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    em = db.query(Email).filter(Email.id == email_id, Email.company_id == company.id).first()
    if not em:
        raise HTTPException(status_code=404, detail="Email not found")

    reply = db.query(Reply).filter(Reply.email_id == em.id).first()
    if reply:
        reply.reply_body = req.reply_body
    else:
        reply = Reply(email_id=em.id, company_id=company.id, reply_body=req.reply_body)
        db.add(reply)

    db.commit()
    return {"message": "Reply updated", "reply_id": reply.id}


class RegenerateRequest(BaseModel):
    language: Optional[str] = None  # 'ar', 'fr', 'en' — overrides company default if provided


@router.post("/{email_id}/regenerate")
def regenerate_reply(
    email_id: str,
    req: RegenerateRequest = RegenerateRequest(),
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    """Re-generate the AI reply for an email, optionally in a different language."""
    em = db.query(Email).filter(Email.id == email_id, Email.company_id == company.id).first()
    if not em:
        raise HTTPException(status_code=404, detail="Email not found")

    # Determine target language: request override > company default > email detected language
    target_lang = req.language or company.default_language or em.language or "ar"
    if target_lang not in ("ar", "fr", "en"):
        target_lang = "ar"

    logger.info(f"Regenerating reply for email {email_id}: target_lang={target_lang}, company={company.name}")

    result = ai_generate_reply(
        subject=em.subject or "",
        body=em.body or "",
        language=target_lang,
        company=company,
        db=db,
        channel="email",
        force_language=bool(req.language),
    )
    if result.get("ai_error"):
        # Keep the existing draft instead of overwriting it with a holding reply.
        raise HTTPException(status_code=503, detail="AI service is unavailable right now. Please try again shortly.")

    new_reply_body = result.get("reply", "")
    em.confidence = result.get("confidence", 0)
    em.review_reason = result.get("review_reason") or None

    # Update or create the reply record
    reply = db.query(Reply).filter(Reply.email_id == em.id).first()
    if reply:
        reply.reply_body = new_reply_body
        reply.status = "draft"
        reply.sent_at = None
    else:
        reply = Reply(
            email_id=em.id,
            company_id=company.id,
            reply_body=new_reply_body,
            status="draft",
        )
        db.add(reply)

    db.commit()
    return {
        "message": "Reply regenerated",
        "reply_id": reply.id,
        "reply_body": new_reply_body,
        "language": target_lang,
        "confidence": result.get("confidence", 0),
        "review_reason": result.get("review_reason"),
    }


@router.post("/{email_id}/send")
def send_reply_endpoint(
    email_id: str,
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    em = db.query(Email).filter(Email.id == email_id, Email.company_id == company.id).first()
    if not em:
        raise HTTPException(status_code=404, detail="Email not found")

    reply = db.query(Reply).filter(Reply.email_id == em.id).first()
    if not reply:
        raise HTTPException(status_code=400, detail="No reply drafted for this email")

    if not company.smtp_password_encrypted:
        raise HTTPException(status_code=400, detail="SMTP not configured")

    try:
        smtp_password = decrypt(company.smtp_password_encrypted)
    except Exception as dec_err:
        import logging
        logging.getLogger(__name__).error(f"SMTP decrypt error for {company.name}: {dec_err}")
        # Fallback: maybe it's stored as plain-text OAuth JSON (not double-encrypted)
        smtp_password = company.smtp_password_encrypted

    import logging
    logger = logging.getLogger(__name__)
    logger.info(f"Manual send attempt for email {email_id} by {company.name}")

    sent = send_smtp_reply(
        to_email=em.sender,
        subject=em.subject,
        reply_body=reply.reply_body,
        smtp_host=company.smtp_host,
        smtp_user=company.smtp_user,
        smtp_password=smtp_password,
        oauth_provider=company.oauth_provider,
        language=em.language or "en",
        company_name=company.name,
    )

    if sent:
        reply.status = "sent"
        reply.sent_at = datetime.utcnow()
        em.status = "sent"
        # NOTE: do NOT re-increment emails_used_this_month here.
        # The email was already counted when first processed by the scheduler.
        # Only new/fresh emails coming through the auto-pipeline count against the limit.
        db.commit()
        return {"message": "Reply sent successfully"}
    else:
        logger.error(f"SMTP send failed for email {email_id} (company={company.name}, smtp_host={company.smtp_host}, smtp_user={company.smtp_user})")
        raise HTTPException(status_code=500, detail="Failed to send email. Check SMTP settings in your account.")


@router.post("/{email_id}/escalate")
def escalate_email(
    email_id: str,
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    em = db.query(Email).filter(Email.id == email_id, Email.company_id == company.id).first()
    if not em:
        raise HTTPException(status_code=404, detail="Email not found")

    em.status = "escalated"
    db.commit()
    return {"message": "Email escalated to human agent"}


@router.delete("/{email_id}")
def delete_email(
    email_id: str,
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    em = db.query(Email).filter(Email.id == email_id, Email.company_id == company.id).first()
    if not em:
        raise HTTPException(status_code=404, detail="Email not found")
    db.delete(em)
    db.commit()
    return {"message": "Email deleted"}
