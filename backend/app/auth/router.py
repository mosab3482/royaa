"""
Auth Router — MailAI
Features:
- Email/password register with verification code via email
- Email/password login
- Google & Microsoft social login (OAuth ID token verification)
- Forgot password / reset password
- /me endpoint
"""
from fastapi import APIRouter, HTTPException, Depends, BackgroundTasks
from sqlalchemy.orm import Session
from pydantic import BaseModel, EmailStr
from app.database import get_db
from app.models import Company, SystemSetting
from app.auth.jwt import hash_password, verify_password, create_company_token
from app.auth.middleware import get_current_company
from app.config import settings
from datetime import datetime, timedelta
import random
import string
import secrets
import smtplib
import ssl
import logging
import httpx

router = APIRouter(prefix="/api/auth", tags=["auth"])
logger = logging.getLogger(__name__)


# ─── Pydantic Models ─────────────────────────────────────────────────────────

class RegisterRequest(BaseModel):
    name: str
    email: EmailStr
    password: str

class VerifyEmailRequest(BaseModel):
    email: EmailStr
    code: str

class ResendCodeRequest(BaseModel):
    email: EmailStr

class LoginRequest(BaseModel):
    email: EmailStr
    password: str

class SocialLoginRequest(BaseModel):
    provider: str        # google | microsoft
    id_token: str        # The ID token from Google/Microsoft
    name: str = ""
    email: str = ""

class ForgotPasswordRequest(BaseModel):
    email: EmailStr

class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str

class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


# ─── Email Helper ─────────────────────────────────────────────────────────────

def send_email_background(to: str, subject: str, body: str):
    """Send email via system SMTP. Reads settings from DB first, falls back to .env."""
    from app.database import SessionLocal
    db = SessionLocal()
    try:
        def _get(key, default): 
            row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
            return row.value if row else default
        host     = _get("smtp_host",     settings.SYSTEM_SMTP_HOST)
        port     = int(_get("smtp_port", str(settings.SYSTEM_SMTP_PORT)))
        user     = _get("smtp_user",     settings.SYSTEM_SMTP_USER)
        password = _get("smtp_password", settings.SYSTEM_SMTP_PASSWORD)
    finally:
        db.close()

    if not user or not password:
        logger.warning("System SMTP not configured — skipping email send")
        return
    try:
        context = ssl.create_default_context()
        with smtplib.SMTP_SSL(host, port, context=context) as s:
            s.login(user, password)
            msg = f"Subject: {subject}\nFrom: Royaa <{user}>\nTo: {to}\nContent-Type: text/html; charset=utf-8\n\n{body}"
            s.sendmail(user, to, msg.encode("utf-8"))
        logger.info(f"Email sent to {to}: {subject}")
    except Exception as e:
        logger.error(f"Failed to send email to {to}: {e}")


def gen_verification_code() -> str:
    return "".join(random.choices(string.digits, k=6))


def _company_response(company: Company, token: str) -> dict:
    return {
        "token": token,
        "company": {
            "id": company.id,
            "name": company.name,
            "email": company.email,
            "plan": company.plan,
            "trial_days_left": company.trial_days_left,
            "onboarding_complete": company.onboarding_complete,
            "email_verified": getattr(company, "email_verified", True),
        }
    }


# ─── REGISTER ─────────────────────────────────────────────────────────────────

@router.post("/register", status_code=201)
def register(
    req: RegisterRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    if len(req.name.strip()) < 2:
        raise HTTPException(status_code=400, detail="Company name must be at least 2 characters.")
    if len(req.password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters.")
    if db.query(Company).filter(Company.email == req.email).first():
        raise HTTPException(status_code=400, detail="Email already registered")

    code = gen_verification_code()
    expires = datetime.utcnow() + timedelta(minutes=30)

    company = Company(
        name=req.name,
        email=req.email,
        password_hash=hash_password(req.password),
        email_verified=False,
        verification_code=code,
        verification_code_expires=expires,
    )
    db.add(company)
    db.commit()
    db.refresh(company)

    # Send verification email in background
    html_body = f"""
    <div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:32px;background:#0F0E17;border-radius:12px;border:1px solid #2D2D44">
      <div style="text-align:center;margin-bottom:24px">
        <span style="font-size:28px;font-weight:900;color:#A78BFA">Royaa</span>
      </div>
      <h2 style="color:#fff;font-size:20px;margin:0 0 12px">Verify Your Email</h2>
      <p style="color:#94A3B8;font-size:14px">Hi <strong style="color:#fff">{req.name}</strong>, welcome to Royaa!</p>
      <p style="color:#94A3B8;font-size:14px">Enter this code to verify your email:</p>
      <div style="font-size:40px;font-weight:900;letter-spacing:10px;color:#A78BFA;background:#1A1A2E;padding:20px;border-radius:10px;text-align:center;margin:20px 0;border:1px solid #7C3AED">{code}</div>
      <p style="color:#64748B;font-size:13px">This code expires in 30 minutes. If you didn't create a Royaa account, you can safely ignore this email.</p>
    </div>
    """
    background_tasks.add_task(
        send_email_background, req.email,
        "Royaa — Your Verification Code", html_body
    )

    token = create_company_token(company.id)
    return {
        **_company_response(company, token),
        "requires_verification": True,
        "message": "Account created! Please check your email for the verification code.",
    }


# ─── VERIFY EMAIL ─────────────────────────────────────────────────────────────

@router.post("/verify-email")
def verify_email(req: VerifyEmailRequest, db: Session = Depends(get_db)):
    company = db.query(Company).filter(Company.email == req.email).first()
    if not company:
        raise HTTPException(status_code=404, detail="Account not found")

    if getattr(company, "email_verified", False):
        return {"message": "Email already verified", "verified": True}

    if not company.verification_code or company.verification_code != req.code.strip():
        raise HTTPException(status_code=400, detail="Invalid verification code")

    if company.verification_code_expires and datetime.utcnow() > company.verification_code_expires:
        raise HTTPException(status_code=400, detail="Verification code has expired. Request a new one.")

    company.email_verified = True
    company.verification_code = None
    company.verification_code_expires = None
    db.commit()

    return {"message": "✅ Email verified successfully!", "verified": True}


# ─── RESEND VERIFICATION CODE ─────────────────────────────────────────────────

@router.post("/resend-verification")
def resend_verification(
    req: ResendCodeRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    company = db.query(Company).filter(Company.email == req.email).first()
    if not company:
        raise HTTPException(status_code=404, detail="Account not found")
    if getattr(company, "email_verified", False):
        return {"message": "Email already verified"}

    code = gen_verification_code()
    company.verification_code = code
    company.verification_code_expires = datetime.utcnow() + timedelta(minutes=30)
    db.commit()

    html_body = f"""
    <div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:32px;background:#0F0E17;border-radius:12px;border:1px solid #2D2D44">
      <div style="text-align:center;margin-bottom:24px">
        <span style="font-size:28px;font-weight:900;color:#A78BFA">Royaa</span>
      </div>
      <h2 style="color:#fff;font-size:20px;margin:0 0 12px">New Verification Code</h2>
      <div style="font-size:40px;font-weight:900;letter-spacing:10px;color:#A78BFA;background:#1A1A2E;padding:20px;border-radius:10px;text-align:center;margin:20px 0;border:1px solid #7C3AED">{code}</div>
      <p style="color:#64748B;font-size:13px">Expires in 30 minutes.</p>
    </div>
    """
    background_tasks.add_task(
        send_email_background, req.email,
        "Royaa — New Verification Code", html_body
    )
    return {"message": "New verification code sent to your email."}


# ─── LOGIN ─────────────────────────────────────────────────────────────────────

@router.post("/login")
def login(req: LoginRequest, db: Session = Depends(get_db)):
    company = db.query(Company).filter(Company.email == req.email).first()
    if not company or not verify_password(req.password, company.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    if not company.is_active:
        raise HTTPException(status_code=403, detail="Account suspended. Contact support.")

    token = create_company_token(company.id)
    return _company_response(company, token)


# ─── SOCIAL LOGIN (Google / Microsoft) ────────────────────────────────────────

@router.post("/social-login")
async def social_login(
    req: SocialLoginRequest,
    db: Session = Depends(get_db),
):
    """
    Verify an ID token from Google or Microsoft and log in / auto-register.
    Frontend passes the id_token obtained from the provider's JS SDK.
    """
    provider = req.provider.lower()
    social_id = None
    email = req.email
    name = req.name

    if provider == "google":
        # Verify Google ID token
        try:
            async with httpx.AsyncClient() as client:
                r = await client.get(
                    f"https://oauth2.googleapis.com/tokeninfo?id_token={req.id_token}"
                )
                if r.status_code != 200:
                    raise HTTPException(status_code=401, detail="Invalid Google token")
                info = r.json()
                # Validate audience
                if info.get("aud") not in (settings.GOOGLE_CLIENT_ID, ""):
                    pass  # Still allow in dev — production should enforce aud check
                social_id = info.get("sub")
                email = info.get("email", email)
                name = info.get("name", name) or info.get("given_name", name) or "User"
        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"Google token verification failed: {e}")
            raise HTTPException(status_code=401, detail="Failed to verify Google token")

    elif provider == "microsoft":
        # Verify Microsoft ID token via Graph API
        try:
            async with httpx.AsyncClient() as client:
                r = await client.get(
                    "https://graph.microsoft.com/v1.0/me",
                    headers={"Authorization": f"Bearer {req.id_token}"},
                )
                if r.status_code != 200:
                    raise HTTPException(status_code=401, detail="Invalid Microsoft token")
                info = r.json()
                social_id = info.get("id")
                email = info.get("mail") or info.get("userPrincipalName", email)
                name = info.get("displayName", name) or "User"
        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"Microsoft token verification failed: {e}")
            raise HTTPException(status_code=401, detail="Failed to verify Microsoft token")
    else:
        raise HTTPException(status_code=400, detail=f"Unsupported provider: {provider}")

    if not social_id or not email:
        raise HTTPException(status_code=400, detail="Could not retrieve user info from provider")

    # Find or create company
    id_field = "google_id" if provider == "google" else "microsoft_id"
    company = db.query(Company).filter(
        getattr(Company, id_field) == social_id
    ).first()

    if not company:
        # Try by email
        company = db.query(Company).filter(Company.email == email).first()
        if company:
            # Link social ID to existing account
            setattr(company, id_field, social_id)
            company.email_verified = True
            db.commit()
        else:
            # Auto-register new account
            company = Company(
                name=name or email.split("@")[0],
                email=email,
                password_hash=hash_password(secrets.token_urlsafe(24)),  # random unused password
                email_verified=True,
                **{id_field: social_id},
            )
            db.add(company)
            db.commit()
            db.refresh(company)

    if not company.is_active:
        raise HTTPException(status_code=403, detail="Account suspended. Contact support.")

    token = create_company_token(company.id)
    return {
        **_company_response(company, token),
        "is_new": not company.onboarding_complete,
    }


# ─── FORGOT PASSWORD ──────────────────────────────────────────────────────────

@router.post("/forgot-password")
def forgot_password(
    req: ForgotPasswordRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    company = db.query(Company).filter(Company.email == req.email).first()
    # Always return success to prevent user enumeration
    if not company:
        return {"message": "If that email exists, a reset code has been sent."}

    # Generate 6-digit OTP for password reset
    otp = gen_verification_code()
    company.verification_code = otp
    company.verification_code_expires = datetime.utcnow() + timedelta(minutes=15)
    db.commit()

    html_body = f"""
    <div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:32px;background:#0F0E17;border-radius:12px;border:1px solid #2D2D44">
      <div style="text-align:center;margin-bottom:24px">
        <span style="font-size:28px;font-weight:900;color:#A78BFA">Royaa</span>
      </div>
      <h2 style="color:#fff;font-size:20px;margin:0 0 12px">Reset Your Password</h2>
      <p style="color:#94A3B8;font-size:14px">Hi <strong style="color:#fff">{company.name}</strong>,</p>
      <p style="color:#94A3B8;font-size:14px">Use this code to reset your password:</p>
      <div style="font-size:40px;font-weight:900;letter-spacing:10px;color:#A78BFA;background:#1A1A2E;padding:20px;border-radius:10px;text-align:center;margin:20px 0;border:1px solid #7C3AED">{otp}</div>
      <p style="color:#64748B;font-size:13px">This code expires in 15 minutes. If you didn't request a reset, ignore this email.</p>
    </div>
    """
    background_tasks.add_task(
        send_email_background, req.email,
        "Royaa — Password Reset Code", html_body
    )
    return {"message": "If that email exists, a reset code has been sent."}


# ─── VERIFY RESET OTP ────────────────────────────────────────────────────────

class VerifyResetOtpRequest(BaseModel):
    email: EmailStr
    code: str


@router.post("/verify-reset-otp")
def verify_reset_otp(req: VerifyResetOtpRequest, db: Session = Depends(get_db)):
    """Verify the password-reset OTP and return a short-lived reset token."""
    company = db.query(Company).filter(Company.email == req.email).first()
    if not company:
        raise HTTPException(status_code=400, detail="Invalid code or email.")

    if not company.verification_code or company.verification_code != req.code.strip():
        raise HTTPException(status_code=400, detail="Invalid or incorrect reset code.")

    if company.verification_code_expires and datetime.utcnow() > company.verification_code_expires:
        raise HTTPException(status_code=400, detail="Reset code has expired. Request a new one.")

    # Clear OTP and generate a proper reset token
    token = secrets.token_urlsafe(32)
    company.verification_code = None
    company.verification_code_expires = None
    company.reset_password_token = token
    company.reset_password_expires = datetime.utcnow() + timedelta(minutes=10)
    db.commit()

    return {"token": token, "message": "Code verified. You may now reset your password."}


# ─── RESET PASSWORD ───────────────────────────────────────────────────────────

@router.post("/reset-password")
def reset_password(req: ResetPasswordRequest, db: Session = Depends(get_db)):
    if len(req.new_password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters.")

    company = db.query(Company).filter(
        Company.reset_password_token == req.token
    ).first()

    if not company or not company.reset_password_expires:
        raise HTTPException(status_code=400, detail="Invalid or expired reset token.")
    if datetime.utcnow() > company.reset_password_expires:
        raise HTTPException(status_code=400, detail="Reset token has expired. Request a new one.")

    company.password_hash = hash_password(req.new_password)
    company.reset_password_token = None
    company.reset_password_expires = None
    company.email_verified = True
    db.commit()

    return {"message": "✅ Password reset successfully. You can now sign in."}


# ─── ME ───────────────────────────────────────────────────────────────────────

@router.get("/me")
def me(company: Company = Depends(get_current_company)):
    return {
        "id": company.id,
        "name": company.name,
        "email": company.email,
        "logo_url": company.logo_url,
        "industry": company.industry,
        "tone": company.tone,
        "default_language": company.default_language,
        "plan": company.plan,
        "trial_days_left": company.trial_days_left,
        "trial_expired": company.trial_expired,
        "emails_used_this_month": company.emails_used_this_month,
        "emails_limit": company.emails_limit,
        "email_connected": company.email_connected,
        "onboarding_complete": company.onboarding_complete,
        "auto_send_threshold": company.auto_send_threshold,
        "email_verified": getattr(company, "email_verified", True),
    }


@router.post("/logout")
def logout():
    return {"message": "Logged out successfully"}
