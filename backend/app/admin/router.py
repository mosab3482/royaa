from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import func, desc, text
from pydantic import BaseModel, EmailStr
from app.database import get_db
from app.models import Admin, Company, Email, Payment, KnowledgeBase, SystemSetting
from app.auth.jwt import hash_password, verify_password, create_admin_token
from app.auth.middleware import get_current_admin
from datetime import datetime, timedelta
import logging

router = APIRouter(prefix="/api/admin", tags=["admin"])
logger = logging.getLogger(__name__)


# ─── System Settings helpers ──────────────────────────────────────────────────

def _get_setting(db: Session, key: str, default: str = "") -> str:
    row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
    return row.value if row else default

def _set_setting(db: Session, key: str, value: str):
    row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
    if row:
        row.value = value
        row.updated_at = datetime.utcnow()
    else:
        db.add(SystemSetting(key=key, value=value))
    db.commit()


# ─── Admin Auth ───────────────────────────────────────────────────────────────

class AdminLoginRequest(BaseModel):
    email: EmailStr
    password: str


@router.post("/login")
def admin_login(req: AdminLoginRequest, db: Session = Depends(get_db)):
    admin = db.query(Admin).filter(Admin.email == req.email).first()
    if not admin or not verify_password(req.password, admin.password_hash):
        raise HTTPException(status_code=401, detail="Invalid admin credentials")
    token = create_admin_token(admin.id)
    return {"token": token, "admin": {"id": admin.id, "email": admin.email}}


# ─── Admin Stats ──────────────────────────────────────────────────────────────

@router.get("/stats")
def admin_stats(
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    total_companies = db.query(Company).count()
    active = db.query(Company).filter(Company.is_active == True, Company.plan.in_(["starter", "growth", "business"])).count()
    trial = db.query(Company).filter(Company.plan.in_(["trial", "free"])).count()

    today_start = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    emails_today = db.query(Email).filter(Email.received_at >= today_start).count()

    total_emails = db.query(Email).count()
    auto_replied = db.query(Email).filter(Email.status == "auto_replied").count()
    ai_success = round((auto_replied / total_emails * 100) if total_emails else 0, 1)

    # Monthly revenue
    month_start = datetime.utcnow().replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    monthly_revenue = db.query(func.sum(Payment.amount)).filter(
        Payment.status == "completed", Payment.paid_at >= month_start
    ).scalar() or 0

    total_revenue = db.query(func.sum(Payment.amount)).filter(
        Payment.status == "completed"
    ).scalar() or 0

    # New signups per day (last 30 days)
    thirty_ago = datetime.utcnow() - timedelta(days=30)
    daily_signups = db.query(
        func.date(Company.created_at).label("day"),
        func.count(Company.id).label("count"),
    ).filter(Company.created_at >= thirty_ago).group_by(
        func.date(Company.created_at)
    ).order_by(func.date(Company.created_at)).all()

    # Plan distribution
    plan_dist = db.query(Company.plan, func.count(Company.id).label("count")).group_by(Company.plan).all()

    return {
        "companies": {
            "total": total_companies,
            "active": active,
            "trial": trial,
        },
        "emails": {
            "today": emails_today,
            "total": total_emails,
            "ai_success_rate": ai_success,
        },
        "revenue": {
            "monthly": float(monthly_revenue),
            "total": float(total_revenue),
        },
        "daily_signups": [{"day": str(r.day), "count": r.count} for r in daily_signups],
        "plan_distribution": [{"plan": r.plan, "count": r.count} for r in plan_dist],
    }


# ─── Company Management ───────────────────────────────────────────────────────

@router.get("/companies")
def list_companies(
    plan: str = None,
    status: str = None,
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    q = db.query(Company)
    if plan:
        q = q.filter(Company.plan == plan)
    if status == "active":
        q = q.filter(Company.is_active == True)
    elif status == "suspended":
        q = q.filter(Company.is_active == False)
    elif status == "expiring":
        soon = datetime.utcnow() + timedelta(days=3)
        q = q.filter(Company.plan == "trial", Company.trial_ends_at <= soon, Company.is_active == True)

    companies = q.order_by(desc(Company.created_at)).all()
    return [
        {
            "id": c.id,
            "name": c.name,
            "email": c.email,
            "plan": c.plan,
            "is_active": c.is_active,
            "email_connected": c.email_connected,
            "emails_used_this_month": c.emails_used_this_month,
            "emails_limit": c.emails_limit,
            "trial_days_left": c.trial_days_left,
            "trial_expired": c.trial_expired,
            "created_at": c.created_at.isoformat(),
        }
        for c in companies
    ]


@router.get("/companies/{company_id}")
def get_company(
    company_id: str,
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    c = db.query(Company).filter(Company.id == company_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Company not found")

    files = db.query(KnowledgeBase).filter(KnowledgeBase.company_id == c.id).all()
    recent_emails = db.query(Email).filter(Email.company_id == c.id).order_by(
        desc(Email.received_at)
    ).limit(20).all()
    payments = db.query(Payment).filter(Payment.company_id == c.id).order_by(
        desc(Payment.paid_at)
    ).limit(10).all()

    return {
        "id": c.id,
        "name": c.name,
        "email": c.email,
        "industry": c.industry,
        "plan": c.plan,
        "is_active": c.is_active,
        "email_connected": c.email_connected,
        "imap_user": c.imap_user,
        "smtp_user": c.smtp_user,
        "emails_used_this_month": c.emails_used_this_month,
        "emails_limit": c.emails_limit,
        "trial_days_left": c.trial_days_left,
        "created_at": c.created_at.isoformat(),
        "knowledge_base": [{"filename": f.filename, "file_size": f.file_size} for f in files],
        "recent_emails": [
            {"id": e.id, "sender": e.sender, "subject": e.subject, "status": e.status,
             "received_at": e.received_at.isoformat()} for e in recent_emails
        ],
        "payments": [
            {"amount": float(p.amount), "method": p.payment_method, "status": p.status,
             "paid_at": p.paid_at.isoformat()} for p in payments
        ],
    }


class PlanChangeRequest(BaseModel):
    plan: str
    emails_limit: int = None


PLAN_LIMITS = {
    "trial":    100,
    "free":     50,
    "starter":  300,
    "growth":   2000,
    "business": 999999,
    # legacy names (backward compat)
    "basic":    500,
    "pro":      999999,
}

PLAN_AMOUNTS = {
    "trial":    0.00,
    "free":     0.00,
    "starter":  19.00,
    "growth":   49.00,
    "business": 99.00,
    "basic":    29.00,
    "pro":      79.00,
}


@router.patch("/companies/{company_id}/change-plan")
def change_plan(
    company_id: str,
    req: PlanChangeRequest,
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    c = db.query(Company).filter(Company.id == company_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Company not found")
    c.plan = req.plan
    if req.emails_limit:
        c.emails_limit = req.emails_limit
    else:
        c.emails_limit = PLAN_LIMITS.get(req.plan, 100)
    db.commit()
    logger.info(f"Admin changed {c.name} to plan={req.plan}")
    return {"message": f"Plan changed to {req.plan}"}


@router.patch("/companies/{company_id}/suspend")
def suspend_company(
    company_id: str,
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    c = db.query(Company).filter(Company.id == company_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Company not found")
    c.is_active = not c.is_active
    db.commit()
    action = "reactivated" if c.is_active else "suspended"
    logger.info(f"Admin {action} company {c.name}")
    return {"message": f"Company {action}", "is_active": c.is_active}


@router.patch("/companies/{company_id}/extend-trial")
def extend_trial(
    company_id: str,
    days: int = 7,
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    c = db.query(Company).filter(Company.id == company_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Company not found")
    c.trial_ends_at = (c.trial_ends_at or datetime.utcnow()) + timedelta(days=days)
    db.commit()
    logger.info(f"Admin extended trial for {c.name} by {days} days")
    return {"message": f"Trial extended by {days} days", "new_end": c.trial_ends_at.isoformat()}


@router.delete("/companies/{company_id}")
def delete_company(
    company_id: str,
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    c = db.query(Company).filter(Company.id == company_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Company not found")
    db.delete(c)
    db.commit()
    logger.info(f"Admin deleted company {c.name} ({company_id})")
    return {"message": "Company deleted"}


# ─── Revenue ──────────────────────────────────────────────────────────────────

@router.get("/revenue")
def admin_revenue(
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    payments = db.query(Payment).filter(Payment.status == "completed").order_by(
        desc(Payment.paid_at)
    ).all()

    per_company = {}
    for p in payments:
        cid = str(p.company_id)
        if cid not in per_company:
            per_company[cid] = {"company_id": cid, "total": 0}
        per_company[cid]["total"] += float(p.amount)

    # Add company names
    for cid, data in per_company.items():
        c = db.query(Company).filter(Company.id == cid).first()
        data["company_name"] = c.name if c else "Unknown"

    return {
        "total_revenue": sum(float(p.amount) for p in payments),
        "total_payments": len(payments),
        "by_company": list(per_company.values()),
        "recent_payments": [
            {
                "company_id": str(p.company_id),
                "amount": float(p.amount),
                "currency": p.currency,
                "method": p.payment_method,
                "plan": p.plan,
                "paid_at": p.paid_at.isoformat(),
            }
            for p in payments[:50]
        ],
    }


# ─── System Health ────────────────────────────────────────────────────────────

@router.get("/system-health")
def system_health(
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    # DB check
    try:
        db.execute(text("SELECT 1"))
        db_status = "ok"
    except Exception:
        db_status = "error"

    # Groq API check
    try:
        from app.services.ai_service import client
        client.models.list()
        groq_status = "ok"
    except Exception:
        groq_status = "error"

    active_companies = db.query(Company).filter(
        Company.is_active == True, Company.email_connected == True
    ).count()

    return {
        "database": db_status,
        "groq_api": groq_status,
        "active_polling_companies": active_companies,
        "scheduler": "running",
        "timestamp": datetime.utcnow().isoformat(),
    }


# ─── Approve Card Payment ─────────────────────────────────────────────────────

@router.patch("/payments/{payment_id}/approve")
def approve_payment(
    payment_id: str,
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    p = db.query(Payment).filter(Payment.id == payment_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Payment not found")

    p.status = "completed"
    company = db.query(Company).filter(Company.id == p.company_id).first()
    if company and p.plan:
        company.plan = p.plan
        company.emails_limit = PLAN_LIMITS.get(p.plan, 100)
        company.is_active = True

    db.commit()
    logger.info(f"Admin approved payment {payment_id} for company {p.company_id}")
    return {"message": "Payment approved and plan upgraded"}


# ─── Create First Admin ───────────────────────────────────────────────────────

class CreateAdminRequest(BaseModel):
    email: EmailStr
    password: str
    secret: str   # must match ADMIN_SECRET_KEY to prevent abuse


@router.post("/create-first-admin", status_code=201)
def create_first_admin(req: CreateAdminRequest, db: Session = Depends(get_db)):
    from app.config import settings
    if req.secret != settings.ADMIN_SECRET_KEY:
        raise HTTPException(status_code=403, detail="Invalid secret")

    if db.query(Admin).filter(Admin.email == req.email).first():
        raise HTTPException(status_code=400, detail="Admin already exists")

    admin = Admin(email=req.email, password_hash=hash_password(req.password))
    db.add(admin)
    db.commit()
    return {"message": "Admin account created successfully"}


# ─── Manual Subscription Activation ──────────────────────────────────────────

class ActivateSubscriptionRequest(BaseModel):
    plan: str          # "starter", "growth", or "business"
    months: int = 1    # How many months to give (for tracking purposes)


ALLOWED_PLANS = ("free", "trial", "starter", "growth", "business", "basic", "pro")


@router.post("/companies/{company_id}/activate-subscription")
def activate_subscription(
    company_id: str,
    req: ActivateSubscriptionRequest,
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """Manually activate any subscription plan for a company."""
    c = db.query(Company).filter(Company.id == company_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Company not found")

    plan = req.plan.lower()
    if plan not in ALLOWED_PLANS:
        raise HTTPException(
            status_code=400,
            detail=f"Plan must be one of: {', '.join(ALLOWED_PLANS)}"
        )

    c.plan = plan
    c.emails_limit = PLAN_LIMITS.get(plan, 100)
    c.is_active = True

    # Record manual payment
    p = Payment(
        company_id=c.id,
        amount=PLAN_AMOUNTS.get(plan, 0),
        currency="USD",
        payment_method="manual_admin",
        plan=plan,
        status="completed",
        paid_at=datetime.utcnow(),
    )
    db.add(p)
    db.commit()

    logger.info(f"Admin manually activated {plan} plan for company {c.name} ({company_id})")
    return {
        "message": f"✅ {plan.capitalize()} plan activated for {c.name}",
        "plan": plan,
        "emails_limit": c.emails_limit,
    }


# ─── System SMTP Settings ─────────────────────────────────────────────────────

class SmtpSettingsRequest(BaseModel):
    smtp_host: str = ""
    smtp_port: int = 465
    smtp_user: str = ""
    smtp_password: str = ""   # Leave blank to keep existing password


@router.get("/system-settings")
def get_system_settings(
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """Get current system SMTP settings (used for OTP & notification emails)."""
    from app.config import settings as env
    return {
        "smtp_host":  _get_setting(db, "smtp_host",  env.SYSTEM_SMTP_HOST),
        "smtp_port":  int(_get_setting(db, "smtp_port", str(env.SYSTEM_SMTP_PORT))),
        "smtp_user":  _get_setting(db, "smtp_user",  env.SYSTEM_SMTP_USER),
        "smtp_password_set": bool(_get_setting(db, "smtp_password", env.SYSTEM_SMTP_PASSWORD)),
    }


@router.put("/system-settings")
def update_system_settings(
    req: SmtpSettingsRequest,
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """Update system SMTP settings stored in DB (overrides .env at runtime)."""
    if req.smtp_host:
        _set_setting(db, "smtp_host", req.smtp_host)
    if req.smtp_port:
        _set_setting(db, "smtp_port", str(req.smtp_port))
    if req.smtp_user:
        _set_setting(db, "smtp_user", req.smtp_user)
    if req.smtp_password:
        _set_setting(db, "smtp_password", req.smtp_password)

    logger.info(f"Admin updated system SMTP settings → {req.smtp_user or '(unchanged)'}")
    return {"message": "✅ System SMTP settings updated successfully"}


# ─── Admin: List recent payments ──────────────────────────────────────────────

@router.get("/payments")
def list_payments(
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    payments = db.query(Payment).order_by(desc(Payment.paid_at)).limit(100).all()
    result = []
    for p in payments:
        c = db.query(Company).filter(Company.id == p.company_id).first()
        result.append({
            "id": str(p.id),
            "company_name": c.name if c else "Unknown",
            "company_email": c.email if c else "",
            "amount": float(p.amount),
            "currency": p.currency,
            "method": p.payment_method,
            "plan": p.plan,
            "status": p.status,
            "paid_at": p.paid_at.isoformat(),
        })
    return result

