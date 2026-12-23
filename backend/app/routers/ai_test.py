from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import Company
from app.auth.middleware import get_current_company
from app.services.ai_service import get_kb_debug_info

router = APIRouter(prefix="/api/ai", tags=["ai"])


@router.get("/kb-debug")
def kb_debug(
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    """How much of the knowledge base the AI sees (Knowledge page meter)."""
    return get_kb_debug_info(db, company.id)
