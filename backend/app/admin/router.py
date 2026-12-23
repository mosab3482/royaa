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

MONTHLY_PRICE = {"starter": 9, "growth": 24, "business": 59, "basic": 29, "pro": 79}
PAID_KEYS = tuple(MONTHLY_PRICE)


def _mrr_of(c: Company) -> float:
    from app.payments.router import PLANS
    if c.plan not in PAID_KEYS or not c.is_active:
        return 0.0
    info = PLANS.get(c.plan, {})
    if c.billing_interval == "year" and info.get("price_yearly"):
        return round(info["price_yearly"] / 12, 2)
    return float(info.get("price", MONTHLY_PRICE[c.plan]))


def _fill_days(counts: dict, now: datetime, days: int = 30) -> list:
    """One entry per day for the last `days` days, zero where nobody signed up."""
    out = []
    for i in range(days - 1, -1, -1):
        d = (now - timedelta(days=i)).date().isoformat()
        out.append({"day": d, "count": counts.get(d, 0)})
    return out


@router.get("/stats")
def admin_stats(
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    from app.models import WhatsAppMessage
    now = datetime.utcnow()
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    thirty_ago = now - timedelta(days=30)
    companies = db.query(Company).all()
    total = len(companies)
    paying = [c for c in companies if c.plan in PAID_KEYS and c.is_active]
    trials = [c for c in companies if c.plan == "trial"]
    free = [c for c in companies if c.plan == "free"]

    # Conversion: accounts that ever paid, out of all accounts older than the 14-day trial
    paid_ids = {r[0] for r in db.query(Payment.company_id).filter(Payment.status == "completed", Payment.amount > 0).distinct()}
    mature = [c for c in companies if c.created_at and c.created_at < now - timedelta(days=14)]
    conversion = round(len([c for c in mature if c.id in paid_ids]) / len(mature) * 100, 1) if mature else 0

    # Activation funnel (all time): signed up → connected a channel → added knowledge → got an AI reply → paid
    kb_ids = {r[0] for r in db.query(KnowledgeBase.company_id).distinct()}
    replied_ids = {r[0] for r in db.query(Email.company_id).filter(Email.status.in_(["auto_replied", "approved", "sent", "replied"])).distinct()}
    replied_ids |= {r[0] for r in db.query(WhatsAppMessage.company_id).filter(WhatsAppMessage.status.in_(["auto_replied", "sent", "replied"])).distinct()}
    connected = [c for c in companies if c.email_connected or c.whatsapp_connected or c.meta_page_id]
    funnel = [
        {"step": "Signed up", "count": total},
        {"step": "Connected a channel", "count": len(connected)},
        {"step": "Added knowledge", "count": len([c for c in companies if c.id in kb_ids])},
        {"step": "Got an AI reply", "count": len([c for c in companies if c.id in replied_ids])},
        {"step": "Paid", "count": len([c for c in companies if c.id in paid_ids])},
    ]

    canceled_30 = [c for c in companies if c.canceled_at and c.canceled_at >= thirty_ago]
    reasons = {}
    for c in companies:
        if c.cancel_reason:
            reasons[c.cancel_reason] = reasons.get(c.cancel_reason, 0) + 1
    paying_30_ago = len(paying) + len([c for c in canceled_30 if c.plan not in PAID_KEYS])
    churn = round(len([c for c in canceled_30]) / paying_30_ago * 100, 1) if paying_30_ago else 0

    monthly_revenue = db.query(func.sum(Payment.amount)).filter(Payment.status == "completed", Payment.paid_at >= month_start).scalar() or 0
    total_revenue = db.query(func.sum(Payment.amount)).filter(Payment.status == "completed").scalar() or 0

    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    emails_today = db.query(Email).filter(Email.received_at >= today_start).count()
    chats_today = db.query(WhatsAppMessage).filter(WhatsAppMessage.received_at >= today_start).count()

    daily_signups = db.query(func.date(Company.created_at).label("day"), func.count(Company.id).label("count")) \
        .filter(Company.created_at >= thirty_ago).group_by(func.date(Company.created_at)).order_by(func.date(Company.created_at)).all()
    plan_dist = db.query(Company.plan, func.count(Company.id).label("count")).group_by(Company.plan).all()

    return {
        "companies": {"total": total, "active": len(paying), "trial": len(trials), "free": len(free),
                      "new_30d": len([c for c in companies if c.created_at and c.created_at >= thirty_ago]),
                      "active_7d": len([c for c in companies if c.last_seen_at and c.last_seen_at >= now - timedelta(days=7)])},
        "revenue": {"mrr": round(sum(_mrr_of(c) for c in paying), 2), "monthly": float(monthly_revenue), "total": float(total_revenue),
                    "arpu": round(sum(_mrr_of(c) for c in paying) / len(paying), 2) if paying else 0},
        "conversion": {"trial_to_paid": conversion, "funnel": funnel},
        "churn": {"canceled_30d": len(canceled_30), "rate_30d": churn,
                  "scheduled": len([c for c in companies if c.cancel_at_period_end]), "reasons": reasons},
        "attention": {
            "payment_failed": len([c for c in companies if c.payment_failed_at]),
            "inbox_error": len([c for c in companies if c.email_status == "error"]),
            "trials_ending_3d": len([c for c in trials if c.trial_ends_at and c.trial_ends_at <= now + timedelta(days=3)]),
        },
        "emails": {"today": emails_today, "chats_today": chats_today},
        "daily_signups": _fill_days({str(r.day): r.count for r in daily_signups}, now),
        "plan_distribution": [{"plan": r.plan, "count": r.count} for r in plan_dist],
    }


# ─── Company Management ───────────────────────────────────────────────────────

def _company_row(c: Company) -> dict:
    iso = lambda d: d.isoformat() if d else None  # noqa: E731
    return {
        "id": c.id, "name": c.name, "email": c.email, "plan": c.plan, "is_active": c.is_active,
        "email_connected": c.email_connected, "email_status": c.email_status,
        "channels": [k for k, on in (("email", c.email_connected), ("whatsapp", c.whatsapp_connected),
                                     ("messenger", bool(c.meta_page_id)), ("instagram", bool(c.instagram_account_id))) if on],
        "emails_used_this_month": c.emails_used_this_month, "emails_limit": c.emails_limit,
        "trial_days_left": c.trial_days_left, "trial_expired": c.trial_expired, "trial_ends_at": iso(c.trial_ends_at),
        "billing_provider": c.billing_provider, "billing_interval": c.billing_interval,
        "current_period_end": iso(c.current_period_end), "cancel_at_period_end": bool(c.cancel_at_period_end),
        "cancel_reason": c.cancel_reason, "payment_failed": bool(c.payment_failed_at),
        "mrr": _mrr_of(c), "last_seen_at": iso(c.last_seen_at), "created_at": iso(c.created_at),
    }


def _filtered_companies(db: Session, plan: str = None, status: str = None, q: str = None):
    query = db.query(Company)
    if plan:
        query = query.filter(Company.plan == plan)
    if q:
        like = f"%{q.strip()}%"
        query = query.filter((Company.name.ilike(like)) | (Company.email.ilike(like)))
    now = datetime.utcnow()
    if status == "active":
        query = query.filter(Company.is_active == True)  # noqa: E712
    elif status == "suspended":
        query = query.filter(Company.is_active == False)  # noqa: E712
    elif status == "expiring":
        query = query.filter(Company.plan == "trial", Company.trial_ends_at <= now + timedelta(days=3))
    elif status == "canceling":
        query = query.filter(Company.cancel_at_period_end == True)  # noqa: E712
    elif status == "payment_failed":
        query = query.filter(Company.payment_failed_at.isnot(None))
    elif status == "inbox_error":
        query = query.filter(Company.email_status == "error")
    elif status == "paying":
        query = query.filter(Company.plan.in_(PAID_KEYS), Company.is_active == True)  # noqa: E712
    return query.order_by(desc(Company.created_at))


@router.get("/companies")
def list_companies(
    plan: str = None,
    status: str = None,
    q: str = None,
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    return [_company_row(c) for c in _filtered_companies(db, plan, status, q).limit(1000).all()]


@router.get("/companies.csv")
def export_companies(
    plan: str = None,
    status: str = None,
    q: str = None,
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    import csv, io
    from fastapi.responses import Response
    rows = [_company_row(c) for c in _filtered_companies(db, plan, status, q).all()]
    cols = ["name", "email", "plan", "mrr", "billing_provider", "billing_interval", "current_period_end", "cancel_at_period_end",
            "cancel_reason", "emails_used_this_month", "emails_limit", "trial_ends_at", "last_seen_at", "created_at", "is_active"]
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=cols + ["channels"], extrasaction="ignore")
    w.writeheader()
    for r in rows:
        w.writerow({**r, "channels": " ".join(r["channels"])})
    return Response("\ufeff" + buf.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="royaa-companies-{datetime.utcnow():%Y%m%d}.csv"'})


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
        **{k: v for k, v in _company_row(c).items() if k not in ("id", "name", "email", "plan")},
        "cancel_feedback": c.cancel_feedback,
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
    "trial":    200,
    "free":     50,
    "starter":  500,
    "growth":   2500,
    "business": 10000,
    # legacy names (backward compat)
    "basic":    500,
    "pro":      999999,
}

PLAN_AMOUNTS = {
    "trial":    0.00,
    "free":     0.00,
    "starter":  9.00,
    "growth":   24.00,
    "business": 59.00,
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
    from app.payments.router import cancel_billing_now
    cancel_billing_now(c)   # never leave a card being charged for a deleted account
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

    # AI provider check: the active provider answers a model-list call
    from app.services.ai_providers import get_ai_settings, list_models, AIProviderError
    ai = get_ai_settings()
    active = ai.providers[ai.active]
    if not active.api_key:
        ai_status = "not_configured"
    else:
        try:
            list_models(active)
            ai_status = "ok"
        except AIProviderError:
            ai_status = "error"

    active_companies = db.query(Company).filter(
        Company.is_active == True, Company.email_connected == True
    ).count()

    return {
        "database": db_status,
        "ai_provider": ai.active,
        "ai_api": ai_status,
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
    import hmac
    from app.config import settings, is_weak_secret
    if is_weak_secret(settings.ADMIN_SECRET_KEY):
        raise HTTPException(status_code=403,
                            detail="Admin creation is disabled until ADMIN_SECRET_KEY is set to a long random value")
    if not hmac.compare_digest(req.secret.encode(), settings.ADMIN_SECRET_KEY.encode()):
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

    from app.services.lifecycle import activate_plan, downgrade_to_free
    if plan in ("free", "trial"):
        downgrade_to_free(c)
        c.plan = plan
        c.emails_limit = PLAN_LIMITS.get(plan, 50)
        if plan == "trial":
            c.trial_ends_at = datetime.utcnow() + timedelta(days=14)
        db.commit()
        return {"message": f"{c.name} moved to {plan.capitalize()}", "plan": plan, "emails_limit": c.emails_limit}

    # Paid time stacks on what's left; months=0 means no end date (a complimentary account).
    months = max(0, min(req.months, 36))
    base = c.current_period_end if (c.plan == plan and c.current_period_end and c.current_period_end > datetime.utcnow()) else datetime.utcnow()
    activate_plan(c, plan, "manual", "month", base + timedelta(days=30 * months) if months else None, renews=False)
    c.cancel_at_period_end = bool(months)

    # Record manual payment
    p = Payment(
        company_id=c.id,
        amount=PLAN_AMOUNTS.get(plan, 0) * months,
        currency="USD",
        payment_method="manual_admin",
        plan=plan,
        status="completed",
        paid_at=datetime.utcnow(),
    )
    db.add(p)
    db.commit()

    logger.info(f"Admin manually activated {plan} plan for company {c.name} ({company_id}), months={months}")
    until = f" until {c.current_period_end:%b %d, %Y}" if c.current_period_end else " with no end date"
    return {
        "message": f"{plan_name(plan)} activated for {c.name}{until}",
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


def plan_name(plan: str) -> str:
    from app.payments.router import PLANS
    return PLANS.get(plan, {}).get("name", plan.capitalize())


class UsageRequest(BaseModel):
    emails_limit: int | None = None   # new monthly allowance; omit to keep
    reset_used: bool = False


@router.patch("/companies/{company_id}/usage")
def set_usage(
    company_id: str,
    req: UsageRequest,
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """Reset this month's counter or give a custom allowance (e.g. a goodwill top-up)."""
    c = db.query(Company).filter(Company.id == company_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Company not found")
    if req.reset_used:
        c.emails_used_this_month = 0
    if req.emails_limit is not None:
        c.emails_limit = max(0, req.emails_limit)
    db.commit()
    return {"message": f"{c.name}: {c.emails_used_this_month} / {c.emails_limit} messages this month"}


class BroadcastRequest(BaseModel):
    message: str
    plan: str | None = None        # only this plan; omit for everyone
    kind: str = "info"


@router.post("/broadcast")
def broadcast(
    req: BroadcastRequest,
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """Post an in-app announcement (no email) to every active account, or one plan."""
    from app.models import Notification
    text_ = req.message.strip()
    if not 3 <= len(text_) <= 500:
        raise HTTPException(status_code=400, detail="Message must be 3–500 characters.")
    q = db.query(Company).filter(Company.is_active == True)  # noqa: E712
    if req.plan:
        q = q.filter(Company.plan == req.plan)
    ids = [c.id for c in q.all()]
    for cid in ids:
        db.add(Notification(company_id=cid, type=req.kind if req.kind in ("info", "warning", "success") else "info", message=text_))
    db.commit()
    logger.info(f"Admin broadcast to {len(ids)} accounts")
    return {"message": f"Announcement posted to {len(ids)} account{'s' if len(ids) != 1 else ''}."}


# ─── AI providers ─────────────────────────────────────────────────────────────

class AIProviderUpdate(BaseModel):
    model: str | None = None
    api_key: str | None = None      # blank = keep the saved key
    clear_key: bool = False
    kb_budget: int | None = None


class AISettingsUpdate(BaseModel):
    active_provider: str | None = None
    fallback_provider: str | None = None   # "" = none
    providers: dict[str, AIProviderUpdate] = {}


class AITestRequest(BaseModel):
    provider: str


def _ai_settings_payload() -> dict:
    from app.services.ai_providers import PROVIDERS, get_ai_settings, get_usage_stats
    from app.config import settings as env

    s = get_ai_settings(fresh=True)
    stats = get_usage_stats()
    providers = []
    for name, spec in PROVIDERS.items():
        cfg = s.providers[name]
        providers.append({
            "id": name,
            "label": spec["label"],
            "tier": spec["tier"],
            "note": spec["note"],
            "key_url": spec["key_url"],
            "model": cfg.model,
            "default_model": spec["default_model"],
            "suggested_models": spec["suggested_models"],
            "kb_budget": cfg.kb_budget,
            "default_kb_budget": spec["default_kb_budget"],
            "key_set": bool(cfg.api_key),
            "key_source": "env" if cfg.api_key and cfg.api_key == (getattr(env, spec["env_key"], "") or "").strip() else ("console" if cfg.api_key else None),
            "stats": stats.get(name),
        })
    from app.services.ai_providers import get_alert
    return {"active_provider": s.active, "fallback_provider": s.fallback, "providers": providers, "alert": get_alert()}


@router.get("/ai-settings")
def get_ai_settings_endpoint(admin: Admin = Depends(get_current_admin)):
    """AI providers, the active and fallback choice, and usage since restart. Keys are never returned."""
    return _ai_settings_payload()


@router.put("/ai-settings")
def update_ai_settings(
    req: AISettingsUpdate,
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    from app.services.ai_providers import PROVIDERS, invalidate_settings_cache
    from app.utils.encryption import encrypt

    if req.active_provider is not None:
        if req.active_provider not in PROVIDERS:
            raise HTTPException(status_code=400, detail="Unknown provider")
        _set_setting(db, "ai.active_provider", req.active_provider)
    if req.fallback_provider is not None:
        if req.fallback_provider and req.fallback_provider not in PROVIDERS:
            raise HTTPException(status_code=400, detail="Unknown fallback provider")
        _set_setting(db, "ai.fallback_provider", req.fallback_provider)

    for name, upd in req.providers.items():
        if name not in PROVIDERS:
            raise HTTPException(status_code=400, detail=f"Unknown provider: {name}")
        if upd.model is not None:
            model = upd.model.strip()
            if len(model) > 120:
                raise HTTPException(status_code=400, detail="Model name is too long")
            _set_setting(db, f"ai.{name}.model", model)
        if upd.kb_budget is not None:
            if not 2_000 <= upd.kb_budget <= 80_000:
                raise HTTPException(status_code=400, detail="Knowledge budget must be between 2,000 and 80,000 characters")
            _set_setting(db, f"ai.{name}.kb_budget", str(upd.kb_budget))
        if upd.clear_key:
            _set_setting(db, f"ai.{name}.api_key", "")
        elif upd.api_key and upd.api_key.strip():
            _set_setting(db, f"ai.{name}.api_key", encrypt(upd.api_key.strip()))

    invalidate_settings_cache()
    payload = _ai_settings_payload()
    active = next(p for p in payload["providers"] if p["id"] == payload["active_provider"])
    if not active["key_set"]:
        payload["warning"] = f"{active['label']} has no API key, so replies will use the fallback provider or fail."
    logger.info(f"Admin {admin.email} updated AI settings: active={payload['active_provider']}, fallback={payload['fallback_provider'] or '-'}")
    payload["message"] = "AI settings saved"
    return payload


@router.post("/ai-settings/test")
def test_ai_provider(req: AITestRequest, admin: Admin = Depends(get_current_admin)):
    """Send a short bilingual prompt to one provider and report latency and output."""
    import time
    from app.services.ai_providers import PROVIDERS, get_ai_settings, call_provider, parse_json_object, AIProviderError

    if req.provider not in PROVIDERS:
        raise HTTPException(status_code=400, detail="Unknown provider")
    cfg = get_ai_settings(fresh=True).providers[req.provider]
    if not cfg.api_key:
        raise HTTPException(status_code=400, detail="No API key saved for this provider")

    schema = {
        "type": "object",
        "properties": {"ar": {"type": "string"}, "en": {"type": "string"}},
        "required": ["ar", "en"],
        "additionalProperties": False,
    }
    t0 = time.perf_counter()
    try:
        text, usage = call_provider(
            cfg,
            "You are a connectivity check. Return a JSON object with keys \"ar\" and \"en\".",
            "Write one short welcome sentence for a customer, in Arabic (ar) and English (en).",
            max_tokens=300,
            json_schema=schema,
        )
        data = parse_json_object(text)
    except AIProviderError as e:
        return {"ok": False, "provider": cfg.name, "model": cfg.model, "error": str(e)}
    except ValueError:
        return {"ok": False, "provider": cfg.name, "model": cfg.model, "error": "The model did not return valid JSON"}
    return {
        "ok": True,
        "provider": cfg.name,
        "model": cfg.model,
        "latency_ms": round((time.perf_counter() - t0) * 1000),
        "sample": data,
        "usage": usage,
    }


@router.get("/ai-settings/{provider}/models")
def list_ai_models(provider: str, admin: Admin = Depends(get_current_admin)):
    """Models the provider currently offers for the saved key."""
    from app.services.ai_providers import PROVIDERS, get_ai_settings, list_models, AIProviderError

    if provider not in PROVIDERS:
        raise HTTPException(status_code=400, detail="Unknown provider")
    cfg = get_ai_settings(fresh=True).providers[provider]
    if not cfg.api_key:
        raise HTTPException(status_code=400, detail="Save an API key for this provider first")
    try:
        return {"models": list_models(cfg)}
    except AIProviderError as e:
        raise HTTPException(status_code=502, detail=str(e))


@router.get("/ai-alert")
def get_ai_alert(admin: Admin = Depends(get_current_admin)):
    """Open alert when the active AI provider keeps failing, else null."""
    from app.services.ai_providers import get_alert
    return {"alert": get_alert()}


@router.delete("/ai-alert")
def dismiss_ai_alert(admin: Admin = Depends(get_current_admin)):
    from app.services.ai_providers import clear_alert
    clear_alert()
    return {"message": "Alert dismissed"}

