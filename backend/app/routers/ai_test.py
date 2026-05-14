from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from pydantic import BaseModel
from app.database import get_db
from app.models import Company
from app.auth.middleware import get_current_company
from app.services.ai_service import test_ai_reply, get_kb_debug_info, get_knowledge_text

router = APIRouter(prefix="/api/ai", tags=["ai"])


class TestReplyRequest(BaseModel):
    email_body: str


@router.post("/test-reply")
def test_reply(
    req: TestReplyRequest,
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    """Test the AI reply for a given email body (used in onboarding wizard)."""
    result = test_ai_reply(req.email_body, company, db)
    return {
        "reply": result["reply"],
        "confidence": result["confidence"],
        "category": result["category"],
    }


@router.get("/kb-debug")
def kb_debug(
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    """
    Shows exactly what the AI sees from the knowledge base.
    Useful to verify all file content is loaded correctly.
    """
    return get_kb_debug_info(db, company.id)


@router.get("/kb-preview")
def kb_preview(
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    """Returns the full knowledge base text that gets injected into the AI prompt."""
    kb_text = get_knowledge_text(db, company.id)
    return {
        "total_chars": len(kb_text),
        "total_lines": kb_text.count('\n'),
        "full_text": kb_text,
    }
