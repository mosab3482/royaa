"""
Scheduler — MailAI
Smart Polling strategy:
  - Staggers requests across the interval (prevents IMAP flood)
  - Skips inactive/expired/limit-reached companies efficiently
  - Self-loop prevention: never replies to own email address
  - Automated-sender filter: skips noreply/mailer-daemon senders
  - Suitable for 0–100 subscribers without any cost overhead
  - Webhook is NOT needed at this scale; migrate at 50+ active subscribers

Decision rationale:
  Polling = works with all providers (IMAP, Gmail password, Yahoo)
  Webhook = requires public HTTPS domain, not supported by IMAP protocol
"""
from apscheduler.schedulers.background import BackgroundScheduler
from app.services.imap_service import fetch_company_emails
from app.services.ai_service import generate_reply, classify_email
from app.services.smtp_service import send_reply
from app.utils.language import detect_language
from app.utils.encryption import decrypt
from app.models import Company, Email, Reply, Notification
from app.database import SessionLocal
from app.config import settings
from datetime import datetime
import re
import logging
import time

logger = logging.getLogger(__name__)

# ── Automated-sender detection ──────────────────────────────────────────────
# These patterns in the sender address indicate automated/marketing emails
# that should never receive an AI reply.
_NO_REPLY_PATTERNS = re.compile(
    r"(no.?reply|do.?not.?reply|mailer.?daemon|postmaster|bounce|"
    r"notifications?|alerts?|noreply|automailer|support\+|nrc@|"
    r"automated|donotreply)",
    re.IGNORECASE,
)

def _is_automated_sender(sender: str) -> bool:
    """Return True if the sender looks like an automated/no-reply address."""
    return bool(_NO_REPLY_PATTERNS.search(sender))

def _extract_email_address(sender: str) -> str:
    """Extract bare email from 'Display Name <email@domain>' format."""
    m = re.search(r"<([^>]+)>", sender)
    return m.group(1).strip().lower() if m else sender.strip().lower()


def process_company_emails(company: Company, db) -> None:
    """Full pipeline for one company: IMAP fetch → classify → AI reply → SMTP send."""
    if not company.imap_password_encrypted or not company.smtp_password_encrypted:
        logger.warning(f"[{company.name}] Missing IMAP/SMTP credentials — skipping.")
        return

    try:
        imap_password = decrypt(company.imap_password_encrypted)
        smtp_password = decrypt(company.smtp_password_encrypted)
    except Exception as e:
        logger.error(f"[{company.name}] Decryption error: {e}")
        return

    # fetch_company_emails returns (emails_list, new_encrypted_token_or_None)
    raw_emails, new_encrypted_token = fetch_company_emails(
        imap_host=company.imap_host,
        imap_user=company.imap_user,
        imap_password=imap_password,
        limit=5,
        oauth_provider=company.oauth_provider,
        company_id=str(company.id),
    )

    # Persist refreshed OAuth token so next poll cycle uses the fresh token
    if new_encrypted_token:
        company.imap_password_encrypted = new_encrypted_token
        company.smtp_password_encrypted = new_encrypted_token
        db.commit()
        # Re-decrypt so SMTP send below uses the new password
        try:
            smtp_password = decrypt(new_encrypted_token)
        except Exception:
            pass
        logger.info(f"[{company.name}] Saved refreshed OAuth token to DB")

    for raw in raw_emails:
        # ── Dedup — never process the same message_id twice ──────────────────
        exists = db.query(Email).filter(
            Email.message_id == raw["message_id"],
            Email.company_id == company.id,
        ).first()
        if exists:
            continue

        sender = raw["sender"]
        sender_addr = _extract_email_address(sender)

        # ── Self-loop guard — skip emails from own inbox ──────────────────────
        own_addr = (company.imap_user or "").strip().lower()
        if own_addr and sender_addr == own_addr:
            logger.info(f"[{company.name}] Skipping self-sent email from {sender_addr}")
            continue

        # ── Automated-sender filter — skip noreply / marketing emails ─────────
        if _is_automated_sender(sender):
            logger.info(f"[{company.name}] Skipping automated sender: {sender}")
            # Still save the record so it appears in the inbox, but mark as 'ignored'
            email_obj = Email(
                company_id=company.id,
                message_id=raw["message_id"],
                sender=sender,
                subject=raw["subject"],
                body=raw["body"],
                language="en",
                category="Spam",
                confidence=0,
                status="ignored",
                received_at=datetime.utcnow(),
            )
            db.add(email_obj)
            db.commit()
            continue

        logger.info(f"[{company.name}] New email: {raw['message_id']}")

        language = detect_language(raw["body"] + " " + raw["subject"])

        # ── AI reply generation with rate-limit handling ──────────────────────
        try:
            result = generate_reply(raw["subject"], raw["body"], language, company=company, db=db)
        except Exception as e:
            err_str = str(e).lower()
            if "429" in err_str or "rate_limit" in err_str or "too many requests" in err_str:
                logger.warning(f"[{company.name}] Groq rate limit hit — saving as pending_review: {e}")
                result = {
                    "reply": "Thank you for your email. Our team will get back to you shortly.",
                    "confidence": 0,
                    "category": "General Inquiry",
                }
                # Save email as pending_review so human can reply manually
                email_obj = Email(
                    company_id=company.id,
                    message_id=raw["message_id"],
                    sender=sender,
                    subject=raw["subject"],
                    body=raw["body"],
                    language=language,
                    category="General Inquiry",
                    confidence=0,
                    status="pending_review",
                    received_at=datetime.utcnow(),
                )
                db.add(email_obj)
                company.emails_used_this_month = (company.emails_used_this_month or 0) + 1
                notif = Notification(
                    company_id=company.id,
                    message=f"New email from {sender} needs review (AI rate limit reached)",
                    type="warning",
                )
                db.add(notif)
                db.commit()
                continue  # do NOT increment counter for rate-limited skips
            else:
                raise  # re-raise non-rate-limit errors

        confidence = result["confidence"]
        category   = result["category"]
        reply_text = result["reply"]

        # Determine status based on confidence threshold
        threshold = company.auto_send_threshold or 80
        if confidence >= threshold:
            email_status = "auto_replied"
        elif confidence >= 40:
            email_status = "pending_review"
        else:
            email_status = "escalated"

        # Save email record
        email_obj = Email(
            company_id=company.id,
            message_id=raw["message_id"],
            sender=raw["sender"],
            subject=raw["subject"],
            body=raw["body"],
            language=language,
            category=category,
            confidence=confidence,
            status=email_status,
            received_at=datetime.utcnow(),
        )
        db.add(email_obj)
        db.flush()

        # Increment monthly usage counter (once per processed email)
        company.emails_used_this_month = (company.emails_used_this_month or 0) + 1

        sent = False
        if email_status == "auto_replied":
            sent = send_reply(
                to_email=raw["sender"],
                subject=raw["subject"],
                reply_body=reply_text,
                smtp_host=company.smtp_host,
                smtp_user=company.smtp_user,
                smtp_password=smtp_password,
                oauth_provider=company.oauth_provider,
                language=language,
                company_name=company.name,
            )
            if not sent:
                email_obj.status = "failed"

        reply_obj = Reply(
            email_id=email_obj.id,
            company_id=company.id,
            reply_body=reply_text,
            sent_at=datetime.utcnow() if sent else None,
            status="sent" if sent else "draft",
        )
        db.add(reply_obj)

        # Notify if needs review
        if email_status in ("pending_review", "escalated"):
            notif = Notification(
                company_id=company.id,
                message=f"New email from {raw['sender']} needs review (confidence: {confidence}%)",
                type="warning",
            )
            db.add(notif)

        db.commit()
        logger.info(f"[{company.name}] Processed → status: {email_obj.status} (conf: {confidence}%)")


def poll_all_companies():
    """
    Run every POLL_INTERVAL seconds.
    Smart staggering: adds a small delay between each company to prevent
    simultaneous IMAP connections (important for shared hosting / free tiers).
    """
    logger.info("=== Email polling cycle started ===")
    db = SessionLocal()
    try:
        companies = db.query(Company).filter(
            Company.is_active == True,
            Company.email_connected == True,
        ).all()

        active_count  = 0
        skipped_count = 0

        for i, company in enumerate(companies):
            # Skip trial-expired
            if company.trial_expired:
                skipped_count += 1
                continue

            # Skip if monthly email limit reached
            if (company.emails_used_this_month or 0) >= (company.emails_limit or 100):
                logger.info(f"[{company.name}] Monthly limit reached — skipping")
                skipped_count += 1
                continue

            try:
                process_company_emails(company, db)
                active_count += 1

                # ── Smart stagger ──────────────────────────────────────────
                # Add 2s delay between companies to avoid overwhelming IMAP
                # servers and spread load across the polling interval.
                # With 60s interval and 2s stagger: safely handles 30 companies.
                # At 100+ subscribers: reduce to 0.5s or switch to Webhook.
                if i < len(companies) - 1:
                    time.sleep(2)

            except Exception as e:
                logger.error(f"[{company.name}] Processing error: {e}")
                db.rollback()

        logger.info(
            f"=== Polling cycle done — {active_count} processed, {skipped_count} skipped ==="
        )

    except Exception as e:
        logger.error(f"Scheduler outer error: {e}")
        db.rollback()
    finally:
        db.close()


def reset_monthly_counters():
    """
    Run on the 1st of every month at midnight (UTC).
    Resets emails_used_this_month for all companies on paid plans.
    """
    logger.info("=== Monthly email counter reset started ===")
    db = SessionLocal()
    try:
        companies = db.query(Company).filter(Company.is_active == True).all()
        count = 0
        for company in companies:
            if company.emails_used_this_month and company.emails_used_this_month > 0:
                company.emails_used_this_month = 0
                count += 1
        db.commit()
        logger.info(f"=== Monthly reset done — {count} companies reset ===")
    except Exception as e:
        logger.error(f"Monthly reset error: {e}")
        db.rollback()
    finally:
        db.close()


def start_scheduler() -> BackgroundScheduler:
    """Start the background polling scheduler."""
    scheduler = BackgroundScheduler()

    # ── Email polling (every POLL_INTERVAL seconds) ──────────────────────────
    scheduler.add_job(
        poll_all_companies,
        trigger="interval",
        seconds=settings.POLL_INTERVAL,
        id="inbox_poll",
        replace_existing=True,
    )

    # ── Monthly usage counter reset (1st of each month at 00:00 UTC) ─────────
    scheduler.add_job(
        reset_monthly_counters,
        trigger="cron",
        day=1,
        hour=0,
        minute=0,
        id="monthly_reset",
        replace_existing=True,
    )

    scheduler.start()
    logger.info(f"Scheduler started — polling every {settings.POLL_INTERVAL}s | monthly reset on day 1")
    return scheduler
