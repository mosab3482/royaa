from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import Optional
import imaplib
import smtplib
import ssl
from app.database import get_db
from app.models import Company
from app.auth.middleware import get_current_company
from app.utils.encryption import encrypt, decrypt
import logging

router = APIRouter(prefix="/api/settings", tags=["settings"])
logger = logging.getLogger(__name__)


class ProfileUpdate(BaseModel):
    name: Optional[str] = None
    industry: Optional[str] = None
    tone: Optional[str] = None
    signature: Optional[str] = None
    default_language: Optional[str] = None
    whatsapp_number: Optional[str] = None   # display number e.g. +966501234567


class EmailConnectionUpdate(BaseModel):
    imap_host: Optional[str] = None
    imap_user: Optional[str] = None
    imap_password: Optional[str] = None
    smtp_host: Optional[str] = None
    smtp_user: Optional[str] = None
    smtp_password: Optional[str] = None


class TestConnectionRequest(BaseModel):
    imap_host: str
    imap_user: str
    imap_password: str


class AIConfigUpdate(BaseModel):
    ai_instructions: Optional[str] = None
    auto_send_threshold: Optional[int] = None


@router.get("")
def get_settings(company: Company = Depends(get_current_company)):
    PAID_PLANS = ("starter", "growth", "business", "basic", "pro")
    return {
        # ── Subscription plan (needed by frontend to gate WhatsApp feature) ──
        "plan":        company.plan,
        "is_paid":     company.plan in PAID_PLANS and company.is_active,
        "is_active":   company.is_active,
        "profile": {
            "name":             company.name,
            "industry":         company.industry,
            "tone":             company.tone,
            "signature":        company.signature,
            "default_language": company.default_language,
            "logo_url":         company.logo_url,
            "whatsapp_number":  company.whatsapp_display_number,
        },
        "email_connection": {
            "imap_host":        company.imap_host,
            "imap_user":        company.imap_user,
            "smtp_host":        company.smtp_host,
            "smtp_user":        company.smtp_user,
            "email_connected":  company.email_connected,
            "oauth_provider":   company.oauth_provider,
            "status":           company.email_status,
            "last_error":       company.email_last_error,
        },
        "ai_config": {
            "ai_instructions":      company.ai_instructions,
            "auto_send_threshold":  company.auto_send_threshold,
        },
        "whatsapp": {
            "connected":        company.whatsapp_connected or False,
            "display_number":   company.whatsapp_display_number or "",
            "phone_number_id":  company.whatsapp_phone_number_id or "",
            "plan_allowed":     company.plan in PAID_PLANS and company.is_active,
        },
    }


@router.put("/profile")
def update_profile(
    req: ProfileUpdate,
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    for field, value in req.dict(exclude_none=True).items():
        setattr(company, field, value)
    db.commit()
    db.refresh(company)
    return {"message": "Profile updated", "name": company.name}


def _imap_check(host: str, user: str, password: str) -> str | None:
    """Try a real IMAP login. Returns None on success or a plain-language reason."""
    import socket
    try:
        conn = imaplib.IMAP4_SSL(host, 993, timeout=15)
        conn.login(user, password)
        conn.logout()
        return None
    except imaplib.IMAP4.error as e:
        msg = str(e)
        low = msg.lower()
        if "application-specific password" in low or "app password" in low:
            return "Gmail needs an app password: turn on 2-Step Verification, then create one at myaccount.google.com/apppasswords."
        if "basicauthblocked" in low or ("office365" in host or "outlook" in host):
            return "Microsoft no longer accepts passwords for Outlook mail. Use “Connect with Microsoft” instead."
        if "imap" in low and ("disabled" in low or "not enabled" in low):
            return "IMAP is turned off for this mailbox. Turn it on in your email settings and try again."
        return "The email address or app password was rejected. Use an app password, not your normal password."
    except socket.gaierror:
        return f"Can't find the mail server “{host}”. Check the IMAP host."
    except (socket.timeout, TimeoutError):
        return "The mail server didn't answer. Check the IMAP host, or try again in a minute."
    except Exception as e:
        logger.info(f"IMAP check failed for {user}@{host}: {e}")
        return "Couldn't connect to the mail server. Check the IMAP host."


@router.put("/email-connection")
def update_email_connection(
    req: EmailConnectionUpdate,
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    if req.imap_host is not None:
        company.imap_host = req.imap_host
    if req.imap_user is not None:
        company.imap_user = req.imap_user
    if req.imap_password is not None:
        company.imap_password_encrypted = encrypt(req.imap_password)
    if req.smtp_host is not None:
        company.smtp_host = req.smtp_host
    if req.smtp_user is not None:
        company.smtp_user = req.smtp_user
    if req.smtp_password is not None:
        company.smtp_password_encrypted = encrypt(req.smtp_password)

    # A typed password replaces any Google/Microsoft sign-in; prove it works before saving.
    if req.imap_password:
        reason = _imap_check(company.imap_host or "", company.imap_user or "", req.imap_password)
        if reason:
            db.rollback()
            raise HTTPException(status_code=400, detail=reason)
        company.oauth_provider = None

    # Auto-mark connected if all IMAP fields are present
    if company.imap_host and company.imap_user and company.imap_password_encrypted:
        company.email_connected = True
        company.email_status, company.email_last_error = "ok", None

    db.commit()
    return {"message": "Email connected. Royaa will start reading new messages within a minute."}


@router.post("/test-connection")
def test_connection(req: TestConnectionRequest, company: Company = Depends(get_current_company)):
    """Test IMAP login without saving (signed-in users only, so it can't be used to probe passwords)."""
    reason = _imap_check(req.imap_host, req.imap_user, req.imap_password)
    ok = reason is None
    return {"success": ok, "status": "ok" if ok else "error",
            "message": "Connection works. Save to start replying." if ok else reason}


@router.post("/mark-email-connected")
def mark_email_connected(
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    """Mark email as connected after successful test."""
    company.email_connected = True
    db.commit()
    return {"message": "Email marked as connected"}


@router.put("/ai-config")
def update_ai_config(
    req: AIConfigUpdate,
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    if req.ai_instructions is not None:
        company.ai_instructions = req.ai_instructions
    if req.auto_send_threshold is not None:
        if not (0 <= req.auto_send_threshold <= 100):
            raise HTTPException(status_code=400, detail="Threshold must be 0-100")
        company.auto_send_threshold = req.auto_send_threshold
    db.commit()
    return {"message": "AI configuration updated"}


@router.post("/complete-onboarding")
def complete_onboarding(
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    company.onboarding_complete = True
    db.commit()
    return {"message": "Onboarding complete"}
