import uuid
from sqlalchemy import (
    Column, String, Text, DateTime, ForeignKey,
    Boolean, Integer, Numeric, func
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from datetime import datetime, timedelta
from app.database import Base


def gen_uuid():
    return str(uuid.uuid4())


# ─────────────────────────────────────────────
# TENANTS
# ─────────────────────────────────────────────
class Company(Base):
    __tablename__ = "companies"

    id = Column(UUID(as_uuid=False), primary_key=True, default=gen_uuid)
    name = Column(String(255), nullable=False)
    email = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    logo_url = Column(String(500), nullable=True)
    industry = Column(String(100), nullable=True)
    tone = Column(String(50), default="professional")
    signature = Column(Text, nullable=True)
    default_language = Column(String(10), default="ar")

    # Email connection (passwords stored encrypted)
    imap_host = Column(String(255), nullable=True)
    imap_user = Column(String(255), nullable=True)
    imap_password_encrypted = Column(Text, nullable=True)
    smtp_host = Column(String(255), nullable=True)
    smtp_user = Column(String(255), nullable=True)
    smtp_password_encrypted = Column(Text, nullable=True)
    email_connected = Column(Boolean, default=False)
    oauth_provider = Column(String(20), nullable=True)  # google, microsoft, yahoo, or None (manual)

    # AI configuration
    ai_instructions = Column(Text, nullable=True)
    auto_send_threshold = Column(Integer, default=80)  # confidence %

    # Subscription
    plan = Column(String(20), default="trial")   # trial, basic, pro
    trial_ends_at = Column(DateTime, default=lambda: datetime.utcnow() + timedelta(days=14))
    emails_used_this_month = Column(Integer, default=0)
    emails_limit = Column(Integer, default=200)
    is_active = Column(Boolean, default=True)
    onboarding_complete = Column(Boolean, default=False)

    # Account verification & password reset
    email_verified = Column(Boolean, default=False)
    verification_code = Column(String(10), nullable=True)
    verification_code_expires = Column(DateTime, nullable=True)
    reset_password_token = Column(String(100), nullable=True, index=True)
    reset_password_expires = Column(DateTime, nullable=True)

    # Social login IDs
    google_id = Column(String(255), nullable=True, unique=True)
    microsoft_id = Column(String(255), nullable=True, unique=True)

    created_at = Column(DateTime, default=datetime.utcnow)

    # WhatsApp Business API
    whatsapp_phone_number_id  = Column(String(100), nullable=True)
    whatsapp_token_encrypted  = Column(Text, nullable=True)
    whatsapp_display_number   = Column(String(30), nullable=True)
    whatsapp_connected        = Column(Boolean, default=False)
    whatsapp_waba_id          = Column(String(100), nullable=True)

    # Facebook Page (Messenger) + linked Instagram professional account
    meta_page_id              = Column(String(100), nullable=True, index=True)
    meta_page_name            = Column(String(200), nullable=True)
    meta_page_token_encrypted = Column(Text, nullable=True)
    instagram_account_id      = Column(String(100), nullable=True, index=True)
    instagram_username        = Column(String(100), nullable=True)

    # Subscription lifecycle (who bills, when it renews, whether it will)
    billing_provider          = Column(String(20), nullable=True)   # stripe, paypal, paypal_once, manual
    billing_interval          = Column(String(10), nullable=True)   # month, year
    stripe_customer_id        = Column(String(64), nullable=True, index=True)
    stripe_subscription_id    = Column(String(64), nullable=True, index=True)
    paypal_subscription_id    = Column(String(64), nullable=True, index=True)
    current_period_end        = Column(DateTime, nullable=True)
    cancel_at_period_end      = Column(Boolean, default=False)
    canceled_at               = Column(DateTime, nullable=True)
    cancel_reason             = Column(String(40), nullable=True)
    cancel_feedback           = Column(Text, nullable=True)
    payment_failed_at         = Column(DateTime, nullable=True)

    # Inbox connection health, so a broken login is reported instead of failing silently
    email_status              = Column(String(20), nullable=True)   # ok, error
    email_last_error          = Column(String(300), nullable=True)
    email_checked_at          = Column(DateTime, nullable=True)

    # Account activity and the one-off account emails already sent (JSON object of key -> ISO time)
    last_seen_at              = Column(DateTime, nullable=True)
    lifecycle_sent            = Column(Text, nullable=True)

    # Relationships
    emails = relationship("Email", back_populates="company", cascade="all, delete")
    replies = relationship("Reply", back_populates="company", cascade="all, delete")
    knowledge_base = relationship("KnowledgeBase", back_populates="company", cascade="all, delete")
    payments = relationship("Payment", back_populates="company", cascade="all, delete")
    notifications = relationship("Notification", back_populates="company", cascade="all, delete")
    whatsapp_messages = relationship("WhatsAppMessage", back_populates="company", cascade="all, delete")
    whatsapp_replies = relationship("WhatsAppReply", back_populates="company", cascade="all, delete")

    @property
    def trial_expired(self):
        if self.plan == "trial":
            return datetime.utcnow() > self.trial_ends_at
        return False

    @property
    def trial_days_left(self):
        if self.plan == "trial":
            delta = self.trial_ends_at - datetime.utcnow()
            return max(0, delta.days)
        return None


# ─────────────────────────────────────────────
# KNOWLEDGE BASE
# ─────────────────────────────────────────────
class KnowledgeBase(Base):
    __tablename__ = "knowledge_base"

    id = Column(UUID(as_uuid=False), primary_key=True, default=gen_uuid)
    company_id = Column(UUID(as_uuid=False), ForeignKey("companies.id"), nullable=False, index=True)
    filename = Column(String(255), nullable=False)
    file_type = Column(String(50), nullable=True)
    content = Column(Text, nullable=True)
    file_size = Column(Integer, nullable=True)
    uploaded_at = Column(DateTime, default=datetime.utcnow)

    company = relationship("Company", back_populates="knowledge_base")


# ─────────────────────────────────────────────
# EMAILS
# ─────────────────────────────────────────────
class Email(Base):
    __tablename__ = "emails"

    id = Column(UUID(as_uuid=False), primary_key=True, default=gen_uuid)
    company_id = Column(UUID(as_uuid=False), ForeignKey("companies.id"), nullable=False, index=True)
    message_id = Column(String, index=True)
    sender = Column(String, nullable=False)
    subject = Column(Text, default="(no subject)")
    body = Column(Text, nullable=False)
    language = Column(String(10), default="en")
    category = Column(String(50), default="General Inquiry")
    confidence = Column(Integer, default=0)     # 0-100, computed by ai_service.score_reply
    review_reason = Column(String(300), nullable=True)  # why a person should check the reply
    status = Column(String(20), default="pending")
    # pending / auto_replied / pending_review / escalated / sent / failed
    received_at = Column(DateTime, default=datetime.utcnow)

    company = relationship("Company", back_populates="emails")
    replies = relationship("Reply", back_populates="email", cascade="all, delete")


# ─────────────────────────────────────────────
# REPLIES
# ─────────────────────────────────────────────
class Reply(Base):
    __tablename__ = "replies"

    id = Column(UUID(as_uuid=False), primary_key=True, default=gen_uuid)
    email_id = Column(UUID(as_uuid=False), ForeignKey("emails.id"), nullable=False)
    company_id = Column(UUID(as_uuid=False), ForeignKey("companies.id"), nullable=False, index=True)
    reply_body = Column(Text, nullable=False)
    sent_at = Column(DateTime, nullable=True)
    status = Column(String(20), default="draft")   # draft / sent / failed

    email = relationship("Email", back_populates="replies")
    company = relationship("Company", back_populates="replies")


# ─────────────────────────────────────────────
# PAYMENTS
# ─────────────────────────────────────────────
class Payment(Base):
    __tablename__ = "payments"

    id = Column(UUID(as_uuid=False), primary_key=True, default=gen_uuid)
    company_id = Column(UUID(as_uuid=False), ForeignKey("companies.id"), nullable=False, index=True)
    amount = Column(Numeric(10, 2), nullable=False)
    currency = Column(String(10), default="USD")
    payment_method = Column(String(50), nullable=True)   # paypal, card
    transaction_id = Column(String(255), nullable=True)
    plan = Column(String(20), nullable=True)
    status = Column(String(20), default="pending")       # pending, completed, failed
    card_last4 = Column(String(4), nullable=True)
    paid_at = Column(DateTime, default=datetime.utcnow)

    company = relationship("Company", back_populates="payments")


# ─────────────────────────────────────────────
# ADMINS
# ─────────────────────────────────────────────
class Admin(Base):
    __tablename__ = "admins"

    id = Column(UUID(as_uuid=False), primary_key=True, default=gen_uuid)
    email = Column(String(255), unique=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)


# ─────────────────────────────────────────────
# SYSTEM SETTINGS (admin-editable)
# ─────────────────────────────────────────────
class SystemSetting(Base):
    """Key/value store for admin-configurable system settings.
    Used to store SMTP credentials and other runtime-editable config.
    Values in this table override the corresponding .env variables.
    """
    __tablename__ = "system_settings"

    key = Column(String(100), primary_key=True)
    value = Column(Text, nullable=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


# ─────────────────────────────────────────────
# NOTIFICATIONS
# ─────────────────────────────────────────────
class Notification(Base):
    __tablename__ = "notifications"

    id = Column(UUID(as_uuid=False), primary_key=True, default=gen_uuid)
    company_id = Column(UUID(as_uuid=False), ForeignKey("companies.id"), nullable=False, index=True)
    message = Column(Text, nullable=False)
    type = Column(String(50), default="info")    # info, warning, error
    is_read = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    company = relationship("Company", back_populates="notifications")


# ─────────────────────────────────────────────
# WHATSAPP MESSAGES
# ─────────────────────────────────────────────
class WhatsAppMessage(Base):
    __tablename__ = "whatsapp_messages"

    id            = Column(UUID(as_uuid=False), primary_key=True, default=gen_uuid)
    company_id    = Column(UUID(as_uuid=False), ForeignKey("companies.id"), nullable=False, index=True)
    wa_message_id = Column(String, index=True)          # Meta message ID (for dedup)
    channel       = Column(String(20), default="whatsapp")  # whatsapp / messenger / instagram
    from_number   = Column(String(64), nullable=False)  # phone (WhatsApp) or sender id (Messenger/Instagram)
    body          = Column(Text, nullable=False)
    language      = Column(String(10), default="en")
    category      = Column(String(50), default="General Inquiry")
    confidence    = Column(Integer, default=0)
    review_reason = Column(String(300), nullable=True)
    status        = Column(String(20), default="pending")  # same states as Email
    received_at   = Column(DateTime, default=datetime.utcnow)

    company = relationship("Company", back_populates="whatsapp_messages")
    replies = relationship("WhatsAppReply", back_populates="message", cascade="all, delete")


class WhatsAppReply(Base):
    __tablename__ = "whatsapp_replies"

    id         = Column(UUID(as_uuid=False), primary_key=True, default=gen_uuid)
    message_id = Column(UUID(as_uuid=False), ForeignKey("whatsapp_messages.id"), nullable=False)
    company_id = Column(UUID(as_uuid=False), ForeignKey("companies.id"), nullable=False, index=True)
    reply_body = Column(Text, nullable=False)
    sent_at    = Column(DateTime, nullable=True)
    status     = Column(String(20), default="draft")  # draft / sent / failed

    message = relationship("WhatsAppMessage", back_populates="replies")
    company = relationship("Company", back_populates="whatsapp_replies")
