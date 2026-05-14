from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from sqlalchemy.orm import Session
from typing import List
import os
import io
import logging
from app.database import get_db
from app.models import Company, KnowledgeBase
from app.auth.middleware import get_current_company

router = APIRouter(prefix="/api/knowledge-base", tags=["knowledge-base"])
logger = logging.getLogger(__name__)

MAX_FILE_SIZE = 5 * 1024 * 1024  # 5 MB
MAX_FILES = 10


def extract_text(content: bytes, filename: str, content_type: str) -> str:
    """Extract plain text from uploaded file."""
    ext = filename.lower().rsplit(".", 1)[-1] if "." in filename else ""

    if ext == "txt" or "text/plain" in content_type:
        return content.decode("utf-8", errors="replace")

    if ext == "pdf" or "pdf" in content_type:
        try:
            import fitz  # PyMuPDF
            doc = fitz.open(stream=content, filetype="pdf")
            return "\n".join(page.get_text() for page in doc)
        except Exception as e:
            logger.error(f"PDF extraction error: {e}")
            return ""

    if ext == "docx":
        try:
            from docx import Document
            doc = Document(io.BytesIO(content))
            return "\n".join(p.text for p in doc.paragraphs)
        except Exception as e:
            logger.error(f"DOCX extraction error: {e}")
            return ""

    if ext in ("xlsx", "xls"):
        try:
            import openpyxl
            wb = openpyxl.load_workbook(io.BytesIO(content), data_only=True)
            rows = []
            for sheet in wb.worksheets:
                for row in sheet.iter_rows(values_only=True):
                    rows.append(" | ".join(str(c) for c in row if c is not None))
            return "\n".join(rows)
        except Exception as e:
            logger.error(f"Excel extraction error: {e}")
            return ""

    return content.decode("utf-8", errors="replace")


@router.get("")
def list_files(
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    files = db.query(KnowledgeBase).filter(KnowledgeBase.company_id == company.id).all()
    total_size = sum(f.file_size or 0 for f in files)
    return {
        "files": [
            {
                "id": f.id,
                "filename": f.filename,
                "file_type": f.file_type,
                "file_size": f.file_size,
                "uploaded_at": f.uploaded_at.isoformat(),
                "content_preview": (f.content or "")[:200],
            }
            for f in files
        ],
        "total_files": len(files),
        "total_size_bytes": total_size,
    }


@router.post("/upload", status_code=201)
async def upload_file(
    file: UploadFile = File(...),
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    # Check plan limits
    existing = db.query(KnowledgeBase).filter(KnowledgeBase.company_id == company.id).count()
    limit = 1 if company.plan == "trial" else (10 if company.plan == "basic" else 999)
    if existing >= limit:
        raise HTTPException(status_code=400, detail=f"File limit reached ({limit} files for your plan)")

    content = await file.read()
    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(status_code=400, detail="File too large. Maximum 5MB per file.")

    text = extract_text(content, file.filename, file.content_type or "")
    ext = file.filename.lower().rsplit(".", 1)[-1] if "." in file.filename else "txt"

    kb = KnowledgeBase(
        company_id=company.id,
        filename=file.filename,
        file_type=ext,
        content=text,
        file_size=len(content),
    )
    db.add(kb)
    db.commit()
    db.refresh(kb)

    return {
        "id": kb.id,
        "filename": kb.filename,
        "file_type": kb.file_type,
        "file_size": kb.file_size,
        "content_preview": text[:200],
        "message": "File uploaded and processed successfully",
    }


@router.get("/{file_id}")
def get_file(
    file_id: str,
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    kb = db.query(KnowledgeBase).filter(
        KnowledgeBase.id == file_id,
        KnowledgeBase.company_id == company.id,
    ).first()
    if not kb:
        raise HTTPException(status_code=404, detail="File not found")
    return {
        "id": kb.id,
        "filename": kb.filename,
        "file_type": kb.file_type,
        "file_size": kb.file_size,
        "content": kb.content,
        "uploaded_at": kb.uploaded_at.isoformat(),
    }


@router.delete("/{file_id}")
def delete_file(
    file_id: str,
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    kb = db.query(KnowledgeBase).filter(
        KnowledgeBase.id == file_id,
        KnowledgeBase.company_id == company.id,
    ).first()
    if not kb:
        raise HTTPException(status_code=404, detail="File not found")
    db.delete(kb)
    db.commit()
    return {"message": "File deleted"}
