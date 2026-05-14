#!/usr/bin/env python3
"""
Test script - simulates receiving an email and runs the full AI pipeline.
Run inside container: python /tmp/test_pipeline.py
"""
import sys
sys.path.insert(0, '/app')

from app.database import SessionLocal
from app.models import Company
from app.services.ai_service import generate_reply
from app.services.smtp_service import send_reply
from app.utils.encryption import decrypt
from app.utils.language import detect_language
from app.models import Email, Reply
from datetime import datetime
import logging

logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
logger = logging.getLogger(__name__)

# ─── Fake test email ────────────────────────────────────────────────────────
TEST_EMAIL = {
    "sender": "customer@test.com",
    "subject": "Test - What are your working hours?",
    "body": "Hello, I would like to know what are your working hours and how can I contact support?"
}

def run_test():
    db = SessionLocal()
    try:
        # 1. Get first connected company
        company = db.query(Company).filter(
            Company.email_connected == True,
            Company.is_active == True
        ).first()

        if not company:
            logger.error("❌ No connected company found! Connect email first.")
            return

        logger.info(f"✅ Testing with company: {company.name} ({company.email})")
        logger.info(f"   IMAP: {company.imap_user}")
        logger.info(f"   SMTP: {company.smtp_user}")
        logger.info(f"   Plan: {company.plan} | Threshold: {company.auto_send_threshold}%")

        # 2. Detect language
        language = detect_language(TEST_EMAIL["body"] + " " + TEST_EMAIL["subject"])
        logger.info(f"✅ Language detected: {language}")

        # 3. Generate AI reply
        logger.info("⏳ Generating AI reply...")
        result = generate_reply(
            subject=TEST_EMAIL["subject"],
            body=TEST_EMAIL["body"],
            language=language,
            company=company,
            db=db
        )
        logger.info(f"✅ AI Result:")
        logger.info(f"   Confidence: {result['confidence']}%")
        logger.info(f"   Category:   {result['category']}")
        logger.info(f"   Reply:\n{result['reply'][:300]}...")

        # 4. Determine routing
        threshold = company.auto_send_threshold or 80
        if result["confidence"] >= threshold:
            status = "auto_replied"
        elif result["confidence"] >= 40:
            status = "pending_review"
        else:
            status = "escalated"
        logger.info(f"✅ Status will be: {status}")

        # 5. Save email to DB
        email_obj = Email(
            company_id=company.id,
            message_id=f"<test-{datetime.utcnow().timestamp()}@test.com>",
            sender=TEST_EMAIL["sender"],
            subject=TEST_EMAIL["subject"],
            body=TEST_EMAIL["body"],
            language=language,
            category=result["category"],
            confidence=result["confidence"],
            status=status,
            received_at=datetime.utcnow(),
        )
        db.add(email_obj)
        db.flush()
        logger.info(f"✅ Email saved to DB: {email_obj.id}")

        # 6. Test SMTP send (only if auto_replied)
        if status == "auto_replied" and company.smtp_password_encrypted:
            logger.info("⏳ Testing SMTP send...")
            try:
                smtp_password = decrypt(company.smtp_password_encrypted)
                sent = send_reply(
                    to_email=TEST_EMAIL["sender"],
                    subject=TEST_EMAIL["subject"],
                    reply_body=result["reply"],
                    smtp_host=company.smtp_host,
                    smtp_user=company.smtp_user,
                    smtp_password=smtp_password,
                )
                logger.info(f"{'✅ SMTP sent successfully!' if sent else '❌ SMTP send FAILED'}")
            except Exception as e:
                logger.error(f"❌ SMTP error: {e}")
        elif status != "auto_replied":
            logger.info(f"⏭  SMTP skipped — status is '{status}' (confidence {result['confidence']}% < threshold {threshold}%)")
        else:
            logger.warning("⚠️  No SMTP password configured")

        # 7. Save reply
        reply_obj = Reply(
            email_id=email_obj.id,
            company_id=company.id,
            reply_body=result["reply"],
            status="sent" if status == "auto_replied" else "draft",
        )
        db.add(reply_obj)
        db.commit()
        logger.info("✅ All done! Check your dashboard inbox now.")

    except Exception as e:
        logger.error(f"❌ Pipeline error: {e}", exc_info=True)
        db.rollback()
    finally:
        db.close()

if __name__ == "__main__":
    run_test()
