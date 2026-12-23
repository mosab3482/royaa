"""
Account lifecycle: trial reminders, moving expired trials and lapsed plans to Free, usage warnings.

Runs hourly from the scheduler. Every step is idempotent (keys in Company.lifecycle_sent), so a
restart or a second run never sends the same email twice.
"""
from __future__ import annotations

import logging
import math
from datetime import datetime, timedelta

from app.database import SessionLocal
from app.models import Company
from app.services import system_emails as mail

logger = logging.getLogger(__name__)

PAID_PLANS = ("starter", "growth", "business", "basic", "pro")


def plan_info(plan: str) -> dict:
    from app.payments.router import PLANS
    return PLANS.get(plan) or PLANS["free"]


def plan_label(plan: str) -> str:
    return plan_info(plan)["name"]


def activate_plan(company: Company, plan: str, provider: str, interval: str = "month",
                  period_end: datetime | None = None, renews: bool = True) -> None:
    """Put a company on a paid plan and record who bills it. Caller commits."""
    company.plan = plan
    company.emails_limit = plan_info(plan)["emails_limit"]
    company.is_active = True
    company.billing_provider = provider
    company.billing_interval = interval
    company.current_period_end = period_end
    company.cancel_at_period_end = not renews
    company.canceled_at = None
    company.payment_failed_at = None
    mail.clear_sent(company, f"usage80:{datetime.utcnow():%Y-%m}")


def downgrade_to_free(company: Company) -> None:
    """Move to the perpetual Free plan. Keeps the Stripe customer for invoices and future upgrades."""
    company.plan = "free"
    company.emails_limit = plan_info("free")["emails_limit"]
    company.billing_provider = None
    company.billing_interval = None
    company.stripe_subscription_id = None
    company.paypal_subscription_id = None
    company.current_period_end = None
    company.cancel_at_period_end = False
    company.payment_failed_at = None


def end_trial(db, company: Company, background: bool = False) -> None:
    downgrade_to_free(company)
    db.commit()
    mail.notify(
        db, company, "trial_ended", mail.trial_ended(company),
        "Your free trial ended and you're now on the Free plan (50 AI messages a month, email only). "
        "Nothing was charged. Choose a plan in Billing to turn WhatsApp, Messenger and Instagram back on.",
        kind="warning", background=background,
    )


def send_welcome(db, company: Company, background: bool = True) -> None:
    mail.notify(
        db, company, "welcome", mail.welcome(company),
        "Welcome to Royaa! Add a file about your business in Knowledge, then try the AI on your dashboard.",
        kind="info", background=background,
    )


def check_usage(db, company: Company, background: bool = True) -> None:
    """Warn once a month when 80% of the AI message allowance is used."""
    limit, used = company.emails_limit or 0, company.emails_used_this_month or 0
    if limit <= 0 or used < limit * 0.8:
        return
    mail.notify(
        db, company, f"usage80:{datetime.utcnow():%Y-%m}", mail.usage_warning(company, used, limit),
        f"You've used {used} of {limit} AI messages this month. Upgrade in Billing to keep replies going.",
        kind="warning", background=background,
    )


def process_company(db, company: Company, now: datetime | None = None) -> None:
    now = now or datetime.utcnow()

    if company.plan == "trial" and company.trial_ends_at:
        left = company.trial_ends_at - now
        if left.total_seconds() <= 0:
            end_trial(db, company)
            logger.info("[%s] trial ended, moved to Free", company.name)
        elif left <= timedelta(days=3):
            days = max(1, math.ceil(left.total_seconds() / 86400))
            mail.notify(
                db, company, "trial_ending", mail.trial_ending(company, days),
                f"Your free trial ends in {days} day{'s' if days != 1 else ''}. Nothing is charged; "
                "after that you move to the Free plan unless you choose a paid plan.",
                kind="warning",
            )

    # Cancelled plans, and plans that never renew (manual, one-time PayPal), end on their period end date.
    # Renewing card/PayPal subscriptions are moved by their provider's webhooks instead.
    non_renewing = company.billing_provider in ("manual", "paypal_once")
    if (company.plan in PAID_PLANS and (company.cancel_at_period_end or non_renewing)
            and company.current_period_end and company.current_period_end <= now):
        name = plan_label(company.plan)
        key = f"plan_ended:{company.current_period_end:%Y-%m-%d}"
        downgrade_to_free(company)
        db.commit()
        mail.notify(db, company, key, mail.plan_ended(company, name),
                    f"Your {name} plan has ended and your account is now on the Free plan.", kind="warning")
        logger.info("[%s] %s period ended, moved to Free", company.name, name)

    if not mail.was_sent(company, "welcome") and company.created_at and company.created_at > now - timedelta(days=2) \
            and (company.email_verified or company.google_id or company.microsoft_id):
        send_welcome(db, company, background=False)

    check_usage(db, company, background=False)


def run_lifecycle() -> None:
    db = SessionLocal()
    try:
        for company in db.query(Company).filter(Company.is_active == True).all():  # noqa: E712
            try:
                process_company(db, company)
            except Exception as e:
                db.rollback()
                logger.error("Lifecycle error for %s: %s", company.name, e)
    finally:
        db.close()
