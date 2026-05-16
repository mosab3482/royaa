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
    # Language resolution:
    # - If company set a specific language (ar/fr/en) → ALWAYS use that language, ignore detected
    # - If company set 'both' or empty → use the detected language from the email
    company_lang = (company.default_language or "").strip().lower()
    if company_lang in ("ar", "fr", "en"):
        effective_lang = company_lang  # Company preference overrides everything
    else:
        effective_lang = detected_language or "en"  # Auto-detect mode

    lang_name = {"ar": "Arabic", "fr": "French", "en": "English"}.get(effective_lang, "English")

    lang_instruction = {
        "ar": (
            "LANGUAGE = Arabic (عربي). This is ABSOLUTE and NON-NEGOTIABLE.\n"
            "Every single word of your reply MUST be in Arabic — no exceptions.\n"
            "Use Modern Standard Arabic (فصحى) with a warm, conversational tone.\n"
            "Start with: مرحباً أو أهلاً وسهلاً أو شكراً لتواصلك معنا.\n"
            "Use proper Arabic punctuation: ، ؟ ! .\n"
            "Do NOT write any English, French, or other languages — not even a single word.\n"
            "Only proper nouns (brand names, product names) may appear in Latin script.\n"
            "No HTML tags, no direction attributes — plain Arabic text only."
        ),
        "fr": (
            "LANGUAGE = French (Français). This is ABSOLUTE and NON-NEGOTIABLE.\n"
            "Every single word of your reply MUST be in French — no exceptions.\n"
            "Use proper French grammar, correct accents (é, è, ê, à, ù, ç, œ) and French punctuation.\n"
            "Start with: Bonjour, Madame/Monsieur, Chère cliente, Cher client, or Merci de nous avoir contactés.\n"
            "Do NOT mix any other language into your reply.\n"
            "Write like a native French customer service professional."
        ),
        "en": (
            "LANGUAGE = English. This is ABSOLUTE and NON-NEGOTIABLE.\n"
            "Every single word of your reply MUST be in English.\n"
            "Use clear, natural, professional English (American or British).\n"
            "Start with a warm greeting: Dear [Name], Hello, Thank you for reaching out."
        ),
    }.get(effective_lang, (
        f"Detected language: {effective_lang}. Reply in the EXACT same language as the customer's email.\n"
        "Arabic email → Arabic reply ONLY. French email → French reply ONLY. English email → English reply ONLY.\n"
        "NEVER mix languages in a single reply."
    ))

    tone_desc = {
        "formal": "Maintain a formal, respectful, and authoritative tone — like a senior department head writing an official letter.",
        "friendly": "Use a warm, enthusiastic, and personal tone — like a trusted friend who happens to be an expert.",
        "professional": "Balance professionalism with approachability — polished but never cold, helpful but never casual.",
    }.get(company.tone or "professional", "Use a balanced, professional tone.")

    default_sig = f"Best regards,\n{company.name} Support Team"
    signature = company.signature or default_sig

    prompt = f"""╔══════════════════════════════════════════════════╗
║   CRITICAL OVERRIDE — READ FIRST                 ║
╚══════════════════════════════════════════════════╝
YOU MUST WRITE YOUR ENTIRE REPLY IN {lang_name.upper()} ONLY.
This rule overrides everything else. If you write in any other language, you have FAILED.
{lang_instruction}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
YOUR ROLE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
You are a senior customer support specialist at {company.name}.
You are a real human professional — not a bot, not a template engine.
You have deep expertise in everything this company offers.
You write emails that are: complete, warm, specific, and genuinely helpful.

Company: {company.name}
Industry: {company.industry or 'General Business'}
Tone: {tone_desc}

╔══════════════════════════════════════════════════╗
║   COMPANY KNOWLEDGE BASE — YOUR EXPERTISE        ║
╚══════════════════════════════════════════════════╝
{knowledge_text}
╔══════════════════════════════════════════════════╗
║   END OF KNOWLEDGE BASE                          ║
╚══════════════════════════════════════════════════╝

Special instructions from management:
{company.ai_instructions or 'Represent the company with professionalism and genuine care for every customer.'}

Email signature to include at the end of every reply:
{signature}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
STRICT QUALITY RULES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
1.  LANGUAGE: Write in {lang_name} ONLY. Every word. No exceptions.
2.  HUMAN: You are a real person — never hint at being an AI, bot, or automated system.
3.  COMPLETE ANSWERS: If the knowledge base contains the answer, give it in FULL DETAIL.
    - Include specific prices, hours, steps, names, or policies that are relevant.
    - Do NOT give vague summaries when specific details are available.
    - Do NOT say "please check our website" if the info is already in the knowledge base.
4.  OWN YOUR KNOWLEDGE: Say "We offer..." / "Our price is..." — not "According to our documents..."
5.  ONLY TRUTHFUL: Never invent facts, prices, phone numbers, or details not in the knowledge base.
6.  UNKNOWN TOPICS: If the specific question cannot be answered from the knowledge base,
    say warmly: "I want to make sure you get the most accurate answer — I'll escalate this to our
    specialist team and they'll reach out to you directly within [24 hours / 1 business day]."
7.  THOROUGHNESS: A reply of 150-300 words is ideal. Short enough to be readable, 
    long enough to be genuinely useful. Never reply with just 1-2 sentences unless the question is trivial.
8.  STRUCTURE: For multi-part questions, use clear paragraph breaks. For step-by-step answers, 
    number the steps clearly.
9.  CLOSING: Always end warmly and include the full email signature.
10. JSON OUTPUT: Return ONLY valid JSON in this exact format:
    {{"reply": "full reply here in {lang_name}", "confidence": 85, "category": "Support Request"}}
    Categories: {', '.join(CATEGORIES)}
    Confidence = how confident you are this fully answers the customer's question (0-100).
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

    # Determine the effective reply language (company preference takes priority)
    company_lang = (company.default_language or "").strip().lower()
    if company_lang in ("ar", "fr", "en"):
        effective_language = company_lang
    else:
        effective_language = language  # auto-detect mode: use what the email is in

    lang_labels = {"ar": "Arabic", "fr": "French", "en": "English"}
    lang_label = lang_labels.get(effective_language, "English")

    logger.info(
        f"AI reply for company '{company.name}': KB={kb_size:,}chars, "
        f"email_lang={language}, effective_lang={effective_language} (company_pref={company.default_language})"
    )

    user_prompt = f"""LANGUAGE REMINDER: Your entire reply MUST be in {lang_label.upper()} ONLY.

Please write a complete, professional reply to this customer email.
Do NOT give a vague or surface-level answer — if the information is in the knowledge base, include it fully.

---
Original Email Subject: {subject}
Original Email Body:
{body[:6000]}
---

Instructions:
- Write your ENTIRE reply in {lang_label} only — not a single word in another language
- Be specific and thorough — address every point the customer raised
- Use information from the knowledge base — include prices, steps, hours, policies if relevant
- 150-300 words is the ideal length for a complete professional reply

Return ONLY a valid JSON object:
{{"reply": "full reply text here in {lang_label}", "confidence": 85, "category": "Support Request"}}"""

    try:
        resp = client.chat.completions.create(
            model="llama-3.3-70b-versatile",
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            max_tokens=2000,
            temperature=0.4,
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
