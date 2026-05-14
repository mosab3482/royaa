from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import Company, Notification
from app.auth.middleware import get_current_company
from sqlalchemy import desc

router = APIRouter(prefix="/api/notifications", tags=["notifications"])


@router.get("")
def get_notifications(
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    notifs = (
        db.query(Notification)
        .filter(Notification.company_id == company.id)
        .order_by(desc(Notification.created_at))
        .limit(50)
        .all()
    )
    unread = sum(1 for n in notifs if not n.is_read)
    return {
        "unread_count": unread,
        "notifications": [
            {
                "id": n.id,
                "message": n.message,
                "type": n.type,
                "is_read": n.is_read,
                "created_at": n.created_at.isoformat(),
            }
            for n in notifs
        ],
    }


@router.patch("/{notif_id}/read")
def mark_one_read(
    notif_id: int,
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    notif = db.query(Notification).filter(
        Notification.id == notif_id,
        Notification.company_id == company.id,
    ).first()
    if notif:
        notif.is_read = True
        db.commit()
    return {"message": "Notification marked as read"}


@router.patch("/read-all")
def mark_all_read(
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    db.query(Notification).filter(
        Notification.company_id == company.id, Notification.is_read == False
    ).update({"is_read": True})
    db.commit()
    return {"message": "All notifications marked as read"}
