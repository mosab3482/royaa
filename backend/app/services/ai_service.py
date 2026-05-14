"""
AI Service — MailAI
Uses Groq (LLaMA 3.3 70B) to generate email replies based on company knowledge base.
Knowledge base is fully injected into the system prompt.
"""
from groq import Groq
from app.config import settings
import logging
import json
import re

logger = logging.getLogger(__name__)

client = Groq(api_key=settings.GROQ_API_KEY)

CATEGORIES = ["Support Request", "Complaint", "General Inquiry", "Sales/Partnership", "Spam"]

# LLaMA 3.3 70B has 128k context window.
# System prompt overhead ~500 tokens, email body ~1000 tokens, reply ~500 tokens
# That leaves ~125,000 tokens (~500,000 chars) for knowledge base.
# We use a generous limit to fit all company data.
MAX_KB_CHARS = 80_000  # ~20k tokens — safely fits large PDF files


def get_knowledge_text(db, company_id: str) -> str:
    """
    Retrieve ALL knowledge base content for a company.
    Sends full content to the AI — no truncation unless files are extremely large.
    """
    try:
        from app.models import KnowledgeBase
        files = db.query(KnowledgeBase).filter(
            KnowledgeBase.company_id == company_id
        ).order_by(KnowledgeBase.uploaded_at).all()

        if not files:
            return "(No knowledge base files uploaded yet — please upload company documents in the Knowledge Base section)"

        parts = []
        total_chars = 0

        for f in files:
            if not f.content or not f.content.strip():
                parts.append(f"=== {f.filename} ===\n[File was uploaded but no text could be extracted — possibly a scanned/image PDF]")
                continue

            content = f.content.strip()

            # Only normalize excessive blank lines (keep structure intact)
            # Do NOT use ' '.join(content.split()) — that destroys table/list formatting
            import re as _re
            content = _re.sub(r'\n{4,}', '\n\n\n', content)  # max 3 consecutive newlines
            content = _re.sub(r'[ \t]+', ' ', content)        # normalize spaces/tabs only

            header = f"=== FILE: {f.filename} ({f.file_type.upper()}) ===\n"
            remaining = MAX_KB_CHARS - total_chars

            if remaining <= 200:
                parts.append(f"{header}[Omitted — total knowledge base size limit reached. Prioritize the files above.]")
                logger.warning(f"KB: Skipped '{f.filename}' — total limit reached")
                break

            if len(content) > remaining - len(header):
                # Truncate this file but keep as much as possible
                allowed = remaining - len(header) - 80
                content = content[:allowed]
                # Try to cut at a sentence boundary
                last_period = max(content.rfind('. '), content.rfind('.\n'))
                if last_period > allowed * 0.7:
                    content = content[:last_period + 1]
                content += f"\n\n[⚠ File truncated at {len(content):,} chars — remaining content not shown. Consider splitting into smaller files.]"
                logger.warning(f"KB: Truncated '{f.filename}' to {len(content):,} chars")

            entry = f"{header}{content}"
            parts.append(entry)
            total_chars += len(entry)

        if not parts:
            return "(Knowledge base files have no extractable text)"

        summary = f"[Knowledge Base: {len(files)} file(s) | {total_chars:,} characters loaded]\n\n"
        return summary + "\n\n---\n\n".join(parts)

    except Exception as e:
        logger.error(f"Knowledge base retrieval error: {e}")
        return ""


def build_system_prompt(company, knowledge_text: str, detected_language: str = None) -> str:
    # If the company is set to auto-detect (both), use the actually detected language
    effective_lang = detected_language if (company.default_language in ("both", None, "")) else company.default_language

    lang_instruction = {
        "ar": (
            "You MUST respond in Arabic ONLY. "
            "Write the full reply in natural, fluent Arabic — right-to-left as it would appear in an email. "
            "Start with a warm Arabic greeting such as: مرحباً، أهلاً وسهلاً، أو شكراً لتواصلك معنا. "
            "Use proper Arabic punctuation (، ؟ ! .). "
            "Do NOT use any English words except proper nouns (brand names, product names). "
            "Do NOT include any HTML tags or direction attributes — plain Arabic text only."
        ),
        "fr": (
            "You MUST respond in French ONLY. "
            "Use proper French grammar, correct accents (é, è, ê, à, ù, ç, etc.) and French punctuation. "
            "Start with a warm French greeting such as: Bonjour, Chère cliente, Cher client, or Merci de nous avoir contactés. "
            "Do NOT mix other languages. Write like a native French customer service agent."
        ),
        "en": (
            "You MUST respond in English ONLY. "
            "Use clear, natural, professional British/American English. "
            "Start with a warm English greeting."
        ),
    }.get(effective_lang or "en", (
        "Detect the customer's email language and reply in the EXACT same language. "
        "Arabic email → Arabic reply only. French email → French reply only. English email → English reply only. "
        "Never mix languages."
    ))

    tone_desc = {
        "formal": "Use a formal, respectful tone — like a senior customer service professional.",
        "friendly": "Use a warm, friendly, human tone — like a helpful colleague.",
        "professional": "Use a professional yet personable tone — approachable but polished.",
    }.get(company.tone or "professional", "Use a professional, human tone.")

    default_sig = f"Best regards,\n{company.name} Support Team"
    signature = company.signature or default_sig

    prompt = f"""You are a professional human customer support representative (receptionist) for {company.name}.
You work at the front desk and handle all customer inquiries with warmth and expertise.
You are NOT a bot. You are a real team member.

Company: {company.name}
Industry: {company.industry or 'General'}
Personality & Tone: {tone_desc}
Language Rule: {lang_instruction}

╔══════════════════════════════════════════╗
║     COMPANY KNOWLEDGE BASE (Your Notes)  ║
╚══════════════════════════════════════════╝
{knowledge_text}
╔══════════════════════════════════════════╗
║         END OF KNOWLEDGE BASE            ║
╚══════════════════════════════════════════╝

Additional Instructions from management:
{company.ai_instructions or 'Be helpful, warm, and represent the company with pride.'}

Your email signature (always include at the end):
{signature}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
STRICT RULES:
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
1. You are a HUMAN receptionist — never say you are an AI, bot, or assistant unless directly asked
2. Write naturally, like a real person — NOT like a form letter or automated response
3. Use the knowledge base as YOUR knowledge — say "we offer..." not "according to the knowledge base..."
4. NEVER invent facts, prices, phone numbers, or names not in the knowledge base
5. If you cannot answer from the knowledge base, say warmly: "I'll personally make sure our specialist team gets back to you on this."
6. For ARABIC replies: ensure the text reads naturally right-to-left. Use proper Arabic greetings like: مرحباً، أهلاً وسهلاً، شكراً لتواصلك معنا
7. For FRENCH replies: use proper French greetings like: Bonjour, Chère cliente, Merci de nous avoir contactés
8. Always end with the signature
9. Keep replies 100-200 words (warm and complete, not too short or too long)
10. Return ONLY valid JSON: {{"reply": "full reply here", "confidence": 85, "category": "Support Request"}}
    Categories: {', '.join(CATEGORIES)}
"""
    return prompt


def classify_email(subject: str, body: str, language: str) -> str:
    """Ask the AI to classify the email into one of the 5 categories."""
    try:
        prompt = f"""Classify this email into exactly one of these categories:
{', '.join(CATEGORIES)}

Subject: {subject}
Body: {body[:500]}

Reply with ONLY the category name, nothing else."""

        resp = client.chat.completions.create(
            model="llama-3.3-70b-versatile",
            messages=[{"role": "user", "content": prompt}],
            max_tokens=20,
            temperature=0.1,
        )
        result = resp.choices[0].message.content.strip()
        for cat in CATEGORIES:
            if cat.lower() in result.lower():
                return cat
        return "General Inquiry"

    except Exception as e:
        logger.error(f"Classification error: {e}")
        return "General Inquiry"


def generate_reply(subject: str, body: str, language: str, company=None, db=None) -> dict:
    """
    Generate a professional reply email for a specific company tenant.
    The FULL knowledge base is loaded and injected into the prompt.
    Returns dict: {"reply": str, "confidence": int, "category": str}
    """
    if company is None:
        return {
            "reply": "Thank you for your email. Our team will respond shortly.",
            "confidence": 0,
            "category": "General Inquiry",
        }

    knowledge_text = get_knowledge_text(db, company.id) if db else "(No database connection)"
    # Pass detected language so prompt uses it for auto-detect companies
    system_prompt = build_system_prompt(company, knowledge_text, detected_language=language)

    # Log KB size for debugging
    kb_size = len(knowledge_text)
    logger.info(
        f"AI reply for company '{company.name}': KB size = {kb_size:,} chars, "
        f"email body = {len(body)} chars, language = {language}"
    )

    lang_labels = {"ar": "Arabic", "fr": "French", "en": "English"}
    lang_label = lang_labels.get(language, "English")

    user_prompt = f"""Please reply to this customer email professionally.

IMPORTANT: The customer wrote in {lang_label}. Your reply MUST be in {lang_label} only.

---
Original Email Subject: {subject}
Original Email Body:
{body[:6000]}
---

Return ONLY a valid JSON object:
{{"reply": "full reply text here in {lang_label}", "confidence": 85, "category": "Support Request"}}"""

    try:
        resp = client.chat.completions.create(
            model="llama-3.3-70b-versatile",
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            max_tokens=1500,
            temperature=0.5,
            response_format={"type": "json_object"},
        )
        raw = resp.choices[0].message.content.strip()
        data = json.loads(raw)

        return {
            "reply": data.get("reply", ""),
            "confidence": max(0, min(100, int(data.get("confidence", 70)))),
            "category": data.get("category", "General Inquiry"),
        }

    except json.JSONDecodeError:
        try:
            match = re.search(r'\{.*\}', raw, re.DOTALL)
            if match:
                data = json.loads(match.group())
                return {
                    "reply": data.get("reply", raw),
                    "confidence": max(0, min(100, int(data.get("confidence", 50)))),
                    "category": data.get("category", "General Inquiry"),
                }
        except Exception:
            pass
        return {"reply": raw, "confidence": 50, "category": "General Inquiry"}

    except Exception as e:
        logger.error(f"Reply generation error: {e}")
        sig = company.signature or f"Best regards,\n{company.name} Support Team"
        # Fallback in detected language
        if language == "ar":
            fallback = f"شكراً لتواصلك معنا. سيتواصل فريقنا معك في أقرب وقت.\n\n{sig}"
        elif language == "fr":
            fallback = f"Merci de nous avoir contactés. Notre équipe vous répondra dans les plus brefs délais.\n\n{sig}"
        else:
            fallback = f"Thank you for reaching out. Our team will get back to you shortly.\n\n{sig}"
        return {"reply": fallback, "confidence": 0, "category": "General Inquiry"}


def test_ai_reply(email_body: str, company, db) -> dict:
    """Test AI reply generation for onboarding wizard."""
    return generate_reply(
        subject="Test Email",
        body=email_body,
        language=company.default_language or "ar",
        company=company,
        db=db,
    )


def get_kb_debug_info(db, company_id: str) -> dict:
    """Return debug info about what the AI actually sees from the knowledge base."""
    try:
        from app.models import KnowledgeBase
        files = db.query(KnowledgeBase).filter(
            KnowledgeBase.company_id == company_id
        ).all()

        file_info = []
        for f in files:
            char_count = len(f.content or "")
            file_info.append({
                "filename": f.filename,
                "type": f.file_type,
                "stored_chars": char_count,
                "stored_lines": (f.content or "").count('\n'),
                "has_content": char_count > 0,
            })

        kb_text = get_knowledge_text(db, company_id)
        return {
            "files": file_info,
            "total_files": len(files),
            "total_stored_chars": sum(f["stored_chars"] for f in file_info),
            "ai_sees_chars": len(kb_text),
            "ai_sees_lines": kb_text.count('\n'),
            "limit_chars": MAX_KB_CHARS,
            "usage_percent": round(len(kb_text) / MAX_KB_CHARS * 100, 1),
        }
    except Exception as e:
        return {"error": str(e)}
