from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import Company, Admin
from app.auth.jwt import decode_company_token, decode_admin_token
from datetime import datetime, timedelta

bearer = HTTPBearer()


def get_current_company(
    creds: HTTPAuthorizationCredentials = Depends(bearer),
    db: Session = Depends(get_db),
) -> Company:
    token = creds.credentials
    company_id = decode_company_token(token)
    if not company_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")

    company = db.query(Company).filter(Company.id == company_id, Company.is_active == True).first()
    if not company:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Company not found or suspended")

    # A finished trial drops to the Free plan on the spot instead of locking the account out.
    if company.trial_expired:
        from app.services.lifecycle import end_trial
        end_trial(db, company, background=True)

    # Remember when the account was last used (at most one write per 10 minutes).
    now = datetime.utcnow()
    if not company.last_seen_at or now - company.last_seen_at > timedelta(minutes=10):
        company.last_seen_at = now
        db.commit()

    return company


def get_current_admin(
    creds: HTTPAuthorizationCredentials = Depends(bearer),
    db: Session = Depends(get_db),
) -> Admin:
    token = creds.credentials
    admin_id = decode_admin_token(token)
    if not admin_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid admin token")

    admin = db.query(Admin).filter(Admin.id == admin_id).first()
    if not admin:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Admin not found")

    return admin
