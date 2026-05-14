from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import func, desc
from app.database import get_db
from app.models import Company, Email, Reply, KnowledgeBase
from app.auth.middleware import get_current_company
from datetime import datetime, timedelta

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


@router.get("/stats")
def get_stats(
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    total = db.query(Email).filter(Email.company_id == company.id).count()
    auto_replied = db.query(Email).filter(
        Email.company_id == company.id, Email.status == "auto_replied"
    ).count()
    pending_review = db.query(Email).filter(
        Email.company_id == company.id, Email.status == "pending_review"
    ).count()
    escalated = db.query(Email).filter(
        Email.company_id == company.id, Email.status == "escalated"
    ).count()

    auto_rate = round((auto_replied / total * 100) if total > 0 else 0, 1)

    # Last 30 days per-day breakdown
    thirty_days_ago = datetime.utcnow() - timedelta(days=30)
    daily = (
        db.query(
            func.date(Email.received_at).label("day"),
            func.count(Email.id).label("count"),
        )
        .filter(Email.company_id == company.id, Email.received_at >= thirty_days_ago)
        .group_by(func.date(Email.received_at))
        .order_by(func.date(Email.received_at))
        .all()
    )

    # Category breakdown
    categories = (
        db.query(Email.category, func.count(Email.id).label("count"))
        .filter(Email.company_id == company.id)
        .group_by(Email.category)
        .all()
    )

    # Recent 10 emails
    recent = (
        db.query(Email)
        .filter(Email.company_id == company.id)
        .order_by(desc(Email.received_at))
        .limit(10)
        .all()
    )

    return {
        "summary": {
            "total_emails_month": company.emails_used_this_month,
            "emails_limit": company.emails_limit,
            "auto_replied": auto_replied,
            "auto_reply_rate": auto_rate,
            "pending_review": pending_review,
            "escalated": escalated,
        },
        "plan": {
            "name": company.plan,
            "trial_days_left": company.trial_days_left,
            "trial_expired": company.trial_expired,
        },
        "daily_emails": [
            {"day": str(r.day), "count": r.count} for r in daily
        ],
        "categories": [
            {"category": r.category or "Unknown", "count": r.count} for r in categories
        ],
        "recent_emails": [
            {
                "id": e.id,
                "sender": e.sender,
                "subject": e.subject,
                "category": e.category,
                "status": e.status,
                "confidence": e.confidence,
                "received_at": e.received_at.isoformat(),
            }
            for e in recent
        ],
    }
