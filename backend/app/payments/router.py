from fastapi import APIRouter, Depends, HTTPException, Request, Header
from sqlalchemy.orm import Session
from pydantic import BaseModel
from app.database import get_db
from app.models import Company, Payment
from app.auth.middleware import get_current_company
from app.config import settings
from datetime import datetime, timedelta
from typing import Optional
from app.services.lifecycle import activate_plan, downgrade_to_free, plan_label
from app.services import system_emails as mail
import httpx
import stripe
import logging

router = APIRouter(prefix="/api/billing", tags=["billing"])
logger = logging.getLogger(__name__)

# Plan keys stay stable (stored on companies); "growth" is shown as "Pro".
# Message limits count every AI-handled message on any channel.
PLANS = {
    "free": {
        "name": "Free", "price": 0, "price_yearly": 0, "emails_limit": 50, "files_limit": 1,
        "features": ["50 AI messages / month", "Email channel", "1 knowledge file", "Review before sending"],
    },
    "trial": {
        "name": "Free Trial", "price": 0, "price_yearly": 0, "emails_limit": 200, "files_limit": 5,
        "features": ["14 days of Pro", "200 AI messages", "Email, WhatsApp, Messenger and Instagram"],
    },
    "starter": {
        "name": "Starter", "price": 9, "price_yearly": 90, "emails_limit": 500, "files_limit": 5,
        "features": ["500 AI messages / month", "Email + WhatsApp", "5 knowledge files", "Arabic, English and French"],
    },
    "growth": {
        "name": "Pro", "price": 24, "price_yearly": 240, "emails_limit": 2500, "files_limit": 999,
        "features": ["2,500 AI messages / month", "Email, WhatsApp, Messenger and Instagram",
                     "Unlimited knowledge files", "Custom AI instructions", "Reply language control"],
    },
    "business": {
        "name": "Business", "price": 59, "price_yearly": 590, "emails_limit": 10000, "files_limit": 999,
        "features": ["10,000 AI messages / month", "Everything in Pro", "Priority email support"],
    },
    # Legacy plans (existing subscribers only)
    "basic": {
        "name": "Basic (Legacy)", "price": 29, "price_yearly": 0, "emails_limit": 500, "files_limit": 10,
        "features": ["500 emails/month", "10 knowledge files"],
    },
    "pro": {
        "name": "Pro (Legacy)", "price": 79, "price_yearly": 0, "emails_limit": 999999, "files_limit": 999,
        "features": ["Unlimited emails", "Unlimited knowledge files"],
    },
}
PAID = ("starter", "growth", "business")


def _stripe_price(plan: str, interval: str) -> str:
    suffix = "_YEARLY" if interval == "year" else ""
    return getattr(settings, f"STRIPE_PRICE_{plan.upper()}{suffix}", "")


def _plan_for_price(price_id: str) -> tuple[Optional[str], str]:
    """Reverse lookup (plan, interval) for a Stripe price, e.g. after a change in the customer portal."""
    for plan in PAID:
        for interval in ("month", "year"):
            if price_id and _stripe_price(plan, interval) == price_id:
                return plan, interval
    return None, "month"


def _ts(value) -> Optional[datetime]:
    return datetime.utcfromtimestamp(int(value)) if value else None


def _sub_period_end(sub) -> Optional[datetime]:
    """Stripe moved current_period_end onto subscription items in newer API versions; read either."""
    end = sub.get("current_period_end")
    if not end:
        items = (sub.get("items") or {}).get("data") or []
        end = items[0].get("current_period_end") if items else None
    return _ts(end)


def _sub_price(sub) -> str:
    items = (sub.get("items") or {}).get("data") or []
    return ((items[0].get("price") or {}).get("id", "")) if items else ""


def _invoice_subscription(invoice) -> str:
    sub = invoice.get("subscription")
    if not sub:
        parent = invoice.get("parent") or {}
        sub = (parent.get("subscription_details") or {}).get("subscription")
    return sub or ""


def _company_for_sub(db: Session, sub) -> Optional[Company]:
    cid = (sub.get("metadata") or {}).get("company_id")
    company = db.query(Company).filter(Company.id == cid).first() if cid else None
    if not company and sub.get("id"):
        company = db.query(Company).filter(Company.stripe_subscription_id == sub["id"]).first()
    if not company and sub.get("customer"):
        company = db.query(Company).filter(Company.stripe_customer_id == sub["customer"]).first()
    return company


def _iso(value: Optional[str]) -> Optional[datetime]:
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).replace(tzinfo=None) if value else None
    except ValueError:
        return None


PAYPAL_BASE = {
    "sandbox": "https://api-m.sandbox.paypal.com",
    "live": "https://api-m.paypal.com",
}


# ─── GET BILLING INFO ────────────────────────────────────────────────────────

@router.get("")
def get_billing(
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    payments = db.query(Payment).filter(Payment.company_id == company.id).order_by(
        Payment.paid_at.desc()
    ).limit(20).all()

    # Determine auto-renewal status from payment history
    latest_payment = payments[0] if payments else None
    auto_renewal = None
    if company.plan != "trial" and latest_payment:
        if latest_payment.payment_method in ("stripe",):
            auto_renewal = {"active": True, "provider": "stripe"}
        elif latest_payment.payment_method in ("paypal_subscription",):
            auto_renewal = {"active": True, "provider": "paypal"}

    return {
        "plan": company.plan,
        "plans": PLANS,
        "emails_used": company.emails_used_this_month,
        "emails_limit": company.emails_limit,
        "trial_days_left": company.trial_days_left,
        "trial_expired": company.trial_expired,
        "stripe_publishable_key": settings.STRIPE_PUBLISHABLE_KEY,
        "paypal_client_id": settings.PAYPAL_CLIENT_ID,
        "paypal_plan_basic": settings.PAYPAL_PLAN_BASIC,
        "paypal_plan_pro": settings.PAYPAL_PLAN_PRO,
        "yearly_available": bool(settings.STRIPE_SECRET_KEY and all(_stripe_price(p, "year") for p in PAID)),
        "auto_renewal": auto_renewal,
        "subscription": _subscription_state(company),
        "payment_history": [
            {
                "id": p.id,
                "amount": float(p.amount),
                "currency": p.currency,
                "method": p.payment_method,
                "plan": p.plan,
                "status": p.status,
                "paid_at": p.paid_at.isoformat(),
            }
            for p in payments
        ],
    }


def _stripe_msg(e) -> str:
    """Stripe's message for the customer when it has one (e.g. card declined); otherwise a plain one. Details go to the log."""
    logger.warning(f"Stripe error: {e!r}")
    return str(getattr(e, "user_message", None) or
               "The payment provider couldn't complete this right now. Please try again in a minute, or email support@royaa.site.")


def _subscription_state(company: Company) -> dict:
    paid = company.plan in PAID or company.plan in ("basic", "pro")
    provider = company.billing_provider
    ends = company.current_period_end
    future = bool(ends and ends > datetime.utcnow())
    return {
        "provider": provider,
        "interval": company.billing_interval,
        "current_period_end": ends.isoformat() if ends else None,
        "cancel_at_period_end": bool(company.cancel_at_period_end),
        "renews": paid and not company.cancel_at_period_end and provider in ("stripe", "paypal"),
        "can_cancel": paid and not company.cancel_at_period_end,
        # Manual and one-time PayPal plans simply end; only a cancelled card subscription can be resumed
        "can_resume": bool(company.cancel_at_period_end and future and provider == "stripe" and company.stripe_subscription_id),
        "portal": bool(company.stripe_customer_id and settings.STRIPE_SECRET_KEY),
        "payment_failed": bool(company.payment_failed_at),
    }


@router.get("/plans")
def public_plans():
    """Prices for the public pricing page (no sign-in needed)."""
    return {
        "plans": {k: PLANS[k] for k in ("free", "starter", "growth", "business")},
        "yearly_available": bool(settings.STRIPE_SECRET_KEY and all(_stripe_price(p, "year") for p in PAID)),
    }


# ─── STRIPE CHECKOUT (Card + Auto-Renewal) ────────────────────────────────────

class StripeCheckoutRequest(BaseModel):
    plan: str
    interval: str = "month"   # month | year


@router.post("/create-stripe-session")
async def create_stripe_session(
    req: StripeCheckoutRequest,
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    """Create a Stripe Checkout session for recurring subscription."""
    if req.plan not in PAID or req.interval not in ("month", "year"):
        raise HTTPException(status_code=400, detail="Invalid plan")

    if not settings.STRIPE_SECRET_KEY:
        raise HTTPException(status_code=503, detail="Stripe is not configured on this server.")

    stripe.api_key = settings.STRIPE_SECRET_KEY
    price_id = _stripe_price(req.plan, req.interval)
    env_name = f"STRIPE_PRICE_{req.plan.upper()}{'_YEARLY' if req.interval == 'year' else ''}"

    if not price_id:
        raise HTTPException(
            status_code=503,
            detail=f"{env_name} is not configured. Add a recurring Price ID (price_...) to .env"
        )

    if price_id and price_id.startswith("prod_"):
        raise HTTPException(
            status_code=503,
            detail=(
                f"{env_name} is a Product ID (prod_...). "
                "You need a Price ID (price_...). "
                "Go to Stripe Dashboard → Products → click the product → "
                "copy the Price ID under 'Pricing' section."
            )
        )

    # Already subscribed by card: switch the existing subscription (prorated) instead of
    # starting a second one, which would bill the customer twice every month.
    if company.billing_provider == "stripe" and company.stripe_subscription_id:
        return _change_stripe_plan(company, req.plan, req.interval, price_id, db)

    customer = {"customer": company.stripe_customer_id} if company.stripe_customer_id else {"customer_email": company.email}
    try:
        session = stripe.checkout.Session.create(
            mode="subscription",
            payment_method_types=["card"],
            allow_promotion_codes=True,
            line_items=[{"price": price_id, "quantity": 1}],
            success_url=f"{settings.FRONTEND_URL}/billing?payment=stripe_success&plan={req.plan}&session_id={{CHECKOUT_SESSION_ID}}",
            cancel_url=f"{settings.FRONTEND_URL}/billing?payment=cancelled",
            client_reference_id=str(company.id),
            **customer,
            metadata={"company_id": str(company.id), "plan": req.plan, "interval": req.interval},
            subscription_data={
                "metadata": {"company_id": str(company.id), "plan": req.plan, "interval": req.interval}
            },
        )
        return {"session_id": session.id, "checkout_url": session.url}
    except stripe.error.StripeError as e:
        logger.error(f"Stripe error: {e}")
        raise HTTPException(status_code=502, detail=str(e.user_message))


def _change_stripe_plan(company: Company, plan: str, interval: str, price_id: str, db: Session) -> dict:
    try:
        sub = stripe.Subscription.retrieve(company.stripe_subscription_id)
    except stripe.error.StripeError as e:
        raise HTTPException(status_code=502, detail=_stripe_msg(e))
    if sub.get("status") not in ("active", "trialing", "past_due"):
        # The old subscription is gone; forget it and let the caller start a fresh checkout.
        company.stripe_subscription_id, company.billing_provider = None, None
        db.commit()
        raise HTTPException(status_code=409, detail="Your previous card subscription has ended. Please try again to start a new one.")
    items = (sub.get("items") or {}).get("data") or []
    if not items:
        raise HTTPException(status_code=502, detail="Stripe subscription has no items.")
    if _sub_price(sub) == price_id and not sub.get("cancel_at_period_end"):
        return {"changed": False, "message": f"You're already on {PLANS[plan]['name']}."}

    upgrade = (PLANS[plan]["price"], interval == "year") > (PLANS.get(company.plan, PLANS["free"])["price"], company.billing_interval == "year")
    try:
        sub = stripe.Subscription.modify(
            sub["id"],
            items=[{"id": items[0]["id"], "price": price_id}],
            cancel_at_period_end=False,
            # Upgrades are charged the prorated difference now; downgrades credit the next invoice.
            proration_behavior="always_invoice" if upgrade else "create_prorations",
            metadata={"company_id": str(company.id), "plan": plan, "interval": interval},
        )
    except stripe.error.StripeError as e:
        raise HTTPException(status_code=402 if isinstance(e, stripe.error.CardError) else 502, detail=_stripe_msg(e))

    activate_plan(company, plan, "stripe", interval, _sub_period_end(sub), renews=True)
    company.stripe_subscription_id = sub["id"]
    db.commit()
    logger.info(f"Stripe plan changed: {company.name} → {plan}/{interval}")
    return {"changed": True, "plan": plan,
            "message": f"You're now on {PLANS[plan]['name']}." + (" The prorated difference was charged to your card." if upgrade else " The unused amount is credited to your next invoice.")}


@router.post("/confirm-stripe-payment")
async def confirm_stripe_payment(
    request: Request,
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    """Confirm a Stripe payment after successful checkout redirect."""
    data = await request.json()
    session_id = data.get("session_id")

    if not session_id:
        raise HTTPException(status_code=400, detail="Invalid request")

    stripe.api_key = settings.STRIPE_SECRET_KEY
    try:
        session = stripe.checkout.Session.retrieve(session_id)
        if session.payment_status != "paid" and session.status != "complete":
            raise HTTPException(status_code=400, detail=f"Payment not completed: {session.payment_status}")

        # Ownership check — the session must have been created for this company,
        # otherwise anyone who learns a session_id could upgrade their own account for free.
        if session.metadata.get("company_id") != str(company.id):
            raise HTTPException(status_code=403, detail="This checkout session does not belong to your account.")

        # The plan is whatever was paid for, never what the browser claims.
        plan = session.metadata.get("plan")
        if plan not in PAID:
            raise HTTPException(status_code=400, detail="Unknown plan on this checkout session.")
        interval = session.metadata.get("interval", "month")

        # The first invoice is also delivered by the invoice.paid webhook: record it under the invoice
        # id so the two paths never count the same payment twice.
        tx_id = session.get("invoice") or session_id
        # Idempotency guard — a page refresh or duplicate confirm call must not double-record the payment.
        already = db.query(Payment).filter(Payment.transaction_id.in_([tx_id, session_id])).first()
        if already:
            return {
                "message": f"Already activated — you are on the {PLANS[plan]['name']} plan.",
                "plan": plan,
                "auto_renewal": True,
            }

        plan_info = PLANS[plan]
        payment = Payment(
            company_id=company.id,
            amount=(session.amount_total or 0) / 100 or plan_info["price"],
            currency="USD",
            payment_method="stripe",
            transaction_id=tx_id,
            plan=plan,
            status="completed",
        )
        db.add(payment)
        period_end = None
        if session.get("subscription"):
            try:
                period_end = _sub_period_end(stripe.Subscription.retrieve(session["subscription"]))
            except stripe.error.StripeError:
                pass
        activate_plan(company, plan, "stripe", interval, period_end, renews=True)
        company.stripe_subscription_id = session.get("subscription")
        company.stripe_customer_id = session.get("customer") or company.stripe_customer_id
        db.commit()
        logger.info(f"Stripe payment confirmed: {session_id} — {company.name} → {plan}")
        return {
            "message": f"Subscription activated! You are now on the {plan_info['name']} plan (renews {'yearly' if interval == 'year' else 'monthly'}).",
            "plan": plan,
            "auto_renewal": True,
        }
    except stripe.error.StripeError as e:
        raise HTTPException(status_code=502, detail=str(e))


# ─── STRIPE WEBHOOK (Auto-Renewal) ───────────────────────────────────────────

@router.post("/stripe-webhook")
async def stripe_webhook(
    request: Request,
    stripe_signature: str = Header(None, alias="stripe-signature"),
    db: Session = Depends(get_db),
):
    """Handle Stripe subscription renewal webhooks."""
    payload = await request.body()

    if not settings.STRIPE_WEBHOOK_SECRET:
        return {"received": True}

    try:
        event = stripe.Webhook.construct_event(
            payload, stripe_signature, settings.STRIPE_WEBHOOK_SECRET
        )
    except (ValueError, stripe.error.SignatureVerificationError) as e:
        raise HTTPException(status_code=400, detail=str(e))

    etype, obj = event["type"], event["data"]["object"]

    if etype == "invoice.paid":
        sub_id = _invoice_subscription(obj)
        if not sub_id:
            return {"received": True}
        # Idempotency guard — Stripe retries webhook delivery, which must not double-count payments.
        if db.query(Payment).filter(Payment.transaction_id == obj["id"]).first():
            return {"received": True}
        sub = stripe.Subscription.retrieve(sub_id)
        company = _company_for_sub(db, sub)
        if company:
            plan, interval = _plan_for_price(_sub_price(sub))
            plan = plan or (sub.get("metadata") or {}).get("plan") or company.plan
            if plan not in PLANS:
                plan = "starter"
            db.add(Payment(
                company_id=company.id,
                amount=float(obj.get("amount_paid") or 0) / 100,
                currency=(obj.get("currency") or "usd").upper(),
                payment_method="stripe",
                transaction_id=obj["id"],
                plan=plan,
                status="completed",
            ))
            activate_plan(company, plan, "stripe", interval, _sub_period_end(sub), renews=not sub.get("cancel_at_period_end"))
            company.stripe_subscription_id = sub["id"]
            company.stripe_customer_id = sub.get("customer") or company.stripe_customer_id
            if obj.get("billing_reason") == "subscription_cycle":
                company.emails_used_this_month = 0
            db.commit()
            logger.info(f"Stripe invoice paid for {company.name} — plan: {plan}")

    elif etype == "invoice.payment_failed":
        sub_id = _invoice_subscription(obj)
        company = db.query(Company).filter(Company.stripe_subscription_id == sub_id).first() if sub_id else None
        if not company and obj.get("customer"):
            company = db.query(Company).filter(Company.stripe_customer_id == obj["customer"]).first()
        if company:
            company.payment_failed_at = datetime.utcnow()
            db.commit()
            mail.notify(db, company, f"payfail:{obj['id']}", mail.payment_failed(company, plan_label(company.plan)),
                        "Your last payment failed. Update your card in Billing so your plan keeps running.",
                        kind="warning", background=True)

    elif etype == "customer.subscription.updated":
        company = _company_for_sub(db, obj)
        if company and obj.get("status") in ("active", "trialing", "past_due"):
            plan, interval = _plan_for_price(_sub_price(obj))
            if plan and plan != company.plan:
                activate_plan(company, plan, "stripe", interval, _sub_period_end(obj))
            company.billing_provider = "stripe"
            company.stripe_subscription_id = obj["id"]
            company.current_period_end = _sub_period_end(obj) or company.current_period_end
            was = bool(company.cancel_at_period_end)
            company.cancel_at_period_end = bool(obj.get("cancel_at_period_end"))
            if company.cancel_at_period_end and not was:
                company.canceled_at = datetime.utcnow()
            db.commit()

    elif etype == "customer.subscription.deleted":
        company = _company_for_sub(db, obj)
        if company and company.stripe_subscription_id in (None, obj["id"]) and company.plan in PLANS and company.plan not in ("free", "trial"):
            name = plan_label(company.plan)
            downgrade_to_free(company)
            db.commit()
            mail.notify(db, company, f"plan_ended:{obj['id']}", mail.plan_ended(company, name),
                        f"Your {name} plan has ended and your account is now on the Free plan.",
                        kind="warning", background=True)
            logger.info(f"Stripe subscription ended for {company.name} — moved to Free")

    return {"received": True}


# ─── PAYPAL HELPERS ───────────────────────────────────────────────────────────

async def get_paypal_token() -> str:
    base = PAYPAL_BASE.get(settings.PAYPAL_MODE, PAYPAL_BASE["sandbox"])
    async with httpx.AsyncClient() as client:
        r = await client.post(
            f"{base}/v1/oauth2/token",
            auth=(settings.PAYPAL_CLIENT_ID, settings.PAYPAL_CLIENT_SECRET),
            data={"grant_type": "client_credentials"},
            headers={"Accept": "application/json"},
        )
        r.raise_for_status()
        return r.json()["access_token"]


# ─── PAYPAL DIAGNOSTICS ───────────────────────────────────────────────────────

@router.get("/paypal-status")
async def paypal_status(company: Company = Depends(get_current_company)):
    """Diagnose PayPal configuration: credentials, mode, and plan activation status."""
    if not settings.PAYPAL_CLIENT_ID or not settings.PAYPAL_CLIENT_SECRET:
        return {"ok": False, "error": "PAYPAL_CLIENT_ID or PAYPAL_CLIENT_SECRET not set in .env"}

    base = PAYPAL_BASE.get(settings.PAYPAL_MODE, PAYPAL_BASE["sandbox"])
    result = {
        "mode": settings.PAYPAL_MODE,
        "base_url": base,
        "client_id_prefix": settings.PAYPAL_CLIENT_ID[:12] + "…",
        "plans": {},
        "token_ok": False,
    }

    # 1. Test credentials
    try:
        token = await get_paypal_token()
        result["token_ok"] = True
    except Exception as e:
        result["error"] = f"Authentication failed: {e}"
        return result

    # 2. Check each plan
    for plan_key, plan_id in [("basic", settings.PAYPAL_PLAN_BASIC), ("pro", settings.PAYPAL_PLAN_PRO)]:
        if not plan_id:
            result["plans"][plan_key] = {"plan_id": None, "status": "NOT_CONFIGURED"}
            continue
        try:
            async with httpx.AsyncClient() as client:
                r = await client.get(
                    f"{base}/v1/billing/plans/{plan_id}",
                    headers={"Authorization": f"Bearer {token}"},
                )
            if r.status_code == 200:
                data = r.json()
                result["plans"][plan_key] = {
                    "plan_id": plan_id,
                    "status": data.get("status"),
                    "name": data.get("name"),
                    "billing_cycles": len(data.get("billing_cycles", [])),
                    "ok": data.get("status") == "ACTIVE",
                }
            else:
                result["plans"][plan_key] = {
                    "plan_id": plan_id,
                    "status": "API_ERROR",
                    "http_code": r.status_code,
                    "detail": r.text[:300],
                    "ok": False,
                }
        except Exception as e:
            result["plans"][plan_key] = {"plan_id": plan_id, "status": "EXCEPTION", "detail": str(e), "ok": False}

    result["ok"] = result["token_ok"] and all(
        p.get("ok") for p in result["plans"].values()
    )
    return result


# ─── PAYPAL SUBSCRIPTION (Auto-Renewal) ─────────────────────────────────────

class CreateSubscriptionRequest(BaseModel):
    plan: str


@router.post("/create-paypal-subscription")
async def create_paypal_subscription(
    req: CreateSubscriptionRequest,
    company: Company = Depends(get_current_company),
):
    """Create a PayPal Billing Subscription (auto-renews monthly)."""
    if req.plan not in ("starter", "growth", "business"):
        raise HTTPException(status_code=400, detail="Invalid plan")
    if not settings.PAYPAL_CLIENT_ID or not settings.PAYPAL_CLIENT_SECRET:
        raise HTTPException(status_code=503, detail="PayPal is not configured.")

    plan_id = (
        settings.PAYPAL_PLAN_STARTER if req.plan == "starter"
        else settings.PAYPAL_PLAN_GROWTH if req.plan == "growth"
        else settings.PAYPAL_PLAN_BUSINESS
    )
    if not plan_id:
        raise HTTPException(
            status_code=503,
            detail=(
                f"PAYPAL_PLAN_{req.plan.upper()} is not configured. "
                "Create a recurring billing plan in PayPal Developer Dashboard → "
                "My Apps → Sandbox → Products → Create Plan, then add the Plan ID to .env"
            )
        )

    base = PAYPAL_BASE.get(settings.PAYPAL_MODE, PAYPAL_BASE["sandbox"])

    try:
        token = await get_paypal_token()

        # ── Pre-validate: ensure the billing plan is ACTIVE ────────────────
        async with httpx.AsyncClient() as client:
            plan_check = await client.get(
                f"{base}/v1/billing/plans/{plan_id}",
                headers={"Authorization": f"Bearer {token}"},
            )
            if plan_check.status_code == 200:
                plan_data = plan_check.json()
                plan_status = plan_data.get("status", "UNKNOWN")
                if plan_status != "ACTIVE":
                    raise HTTPException(
                        status_code=503,
                        detail=(
                            f"PayPal billing plan '{plan_id}' is not ACTIVE (status: {plan_status}). "
                            "Please go to PayPal Developer Dashboard → Sandbox → Products & Plans "
                            "and activate the plan before accepting subscriptions."
                        ),
                    )
            else:
                logger.warning(f"Could not verify PayPal plan status: {plan_check.status_code}")

        async with httpx.AsyncClient() as client:
            r = await client.post(
                f"{base}/v1/billing/subscriptions",
                json={
                    "plan_id": plan_id,
                    "subscriber": {
                        "name": {"given_name": company.name},
                        "email_address": company.email,
                    },
                    "custom_id": f"{company.id}|{req.plan}",
                    "application_context": {
                        "brand_name": "Royaa",
                        "locale": "en-US",
                        "shipping_preference": "NO_SHIPPING",
                        # NOTE: Do NOT include payment_method.payee_preferred here.
                        # IMMEDIATE_PAYMENT_REQUIRED forces PayPal sandbox into the
                        # legacy 'preapproved payments' (hermes flow=1-P) which fails.
                        "user_action": "SUBSCRIBE_NOW",
                        "return_url": f"{settings.FRONTEND_URL}/billing?payment=paypal_sub_success&plan={req.plan}",
                        "cancel_url": f"{settings.FRONTEND_URL}/billing?payment=cancelled",
                    },
                },
                headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
            )
            if not r.is_success:
                try:
                    err = r.json()
                    detail = err.get("message") or err.get("error_description") or r.text
                    issues = err.get("details", [])
                    if issues:
                        detail += " | " + " | ".join(d.get("description", "") for d in issues)
                except Exception:
                    detail = r.text
                logger.error(f"PayPal subscription API error {r.status_code}: {detail}")
                raise HTTPException(status_code=502, detail=f"PayPal API error: {detail}")
            data = r.json()

        approve_url = next((l["href"] for l in data["links"] if l["rel"] == "approve"), None)
        return {"subscription_id": data["id"], "approval_url": approve_url}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"PayPal subscription creation failed: {e}")
        raise HTTPException(status_code=502, detail=f"PayPal error: {str(e)}")


# ─── PAYPAL JS SDK HELPER ────────────────────────────────────────────────────

class GetPlanIdRequest(BaseModel):
    plan: str


@router.post("/get-paypal-plan-id")
async def get_paypal_plan_id(
    req: GetPlanIdRequest,
    company: Company = Depends(get_current_company),
):
    """
    Return the PayPal billing plan ID for the JS SDK createSubscription callback.
    The JS SDK calls this, then passes the plan_id to paypal.Buttons createSubscription.
    This avoids any server-side redirect, letting PayPal's own popup handle checkout.
    """
    if req.plan not in ("starter", "growth", "business"):
        raise HTTPException(status_code=400, detail="Invalid plan")
    plan_id = (
        settings.PAYPAL_PLAN_STARTER if req.plan == "starter"
        else settings.PAYPAL_PLAN_GROWTH if req.plan == "growth"
        else settings.PAYPAL_PLAN_BUSINESS
    )
    if not plan_id:
        raise HTTPException(
            status_code=503,
            detail=f"PAYPAL_PLAN_{req.plan.upper()} is not configured in .env"
        )
    return {"plan_id": plan_id, "custom_id": f"{company.id}|{req.plan}"}


class ActivateSubscriptionRequest(BaseModel):
    subscription_id: str
    plan: str


@router.post("/activate-paypal-subscription")
async def activate_paypal_subscription(
    req: ActivateSubscriptionRequest,
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    """Verify and activate a PayPal subscription after user approval."""
    if req.plan not in ("starter", "growth", "business"):
        raise HTTPException(status_code=400, detail="Invalid plan")

    base = PAYPAL_BASE.get(settings.PAYPAL_MODE, PAYPAL_BASE["sandbox"])
    plan_info = PLANS[req.plan]

    try:
        token = await get_paypal_token()
        async with httpx.AsyncClient() as client:
            r = await client.get(
                f"{base}/v1/billing/subscriptions/{req.subscription_id}",
                headers={"Authorization": f"Bearer {token}"},
            )
            r.raise_for_status()
            data = r.json()

        status = data.get("status")
        if status not in ("ACTIVE", "APPROVED"):
            raise HTTPException(
                status_code=400,
                detail=f"PayPal subscription status: {status}. Expected ACTIVE or APPROVED."
            )

        # Ownership check — the subscription's custom_id must match this company and plan,
        # otherwise anyone who learns a subscription_id could activate it on their own account for free.
        expected_custom_id = f"{company.id}|{req.plan}"
        if data.get("custom_id") != expected_custom_id:
            raise HTTPException(status_code=403, detail="This subscription does not belong to your account.")

        # Idempotency guard — prevent double activation if this endpoint is called twice.
        already = db.query(Payment).filter(Payment.transaction_id == req.subscription_id).first()
        if already:
            return {
                "message": f"Already activated — you are on the {req.plan.capitalize()} plan.",
                "plan": req.plan,
                "auto_renewal": True,
            }

        payment = Payment(
            company_id=company.id,
            amount=plan_info["price"],
            currency="USD",
            payment_method="paypal_subscription",
            transaction_id=req.subscription_id,
            plan=req.plan,
            status="completed",
        )
        db.add(payment)
        next_bill = _iso((data.get("billing_info") or {}).get("next_billing_time")) or datetime.utcnow() + timedelta(days=31)
        activate_plan(company, req.plan, "paypal", "month", next_bill, renews=True)
        company.paypal_subscription_id = req.subscription_id
        db.commit()

        logger.info(f"PayPal subscription activated: {req.subscription_id} — {company.name} → {req.plan}")
        return {
            "message": f"Subscription activated! You are now on the {req.plan.capitalize()} plan (auto-renews monthly).",
            "plan": req.plan,
            "auto_renewal": True,
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


# ─── PAYPAL WEBHOOK (Subscription Events) ────────────────────────────────────

async def verify_paypal_webhook_signature(request: Request, payload: dict) -> bool:
    """Verify a PayPal webhook actually came from PayPal (not a forged request)."""
    if not settings.PAYPAL_WEBHOOK_ID:
        return False
    headers = request.headers
    try:
        token = await get_paypal_token()
        base = PAYPAL_BASE.get(settings.PAYPAL_MODE, PAYPAL_BASE["sandbox"])
        async with httpx.AsyncClient() as client:
            r = await client.post(
                f"{base}/v1/notifications/verify-webhook-signature",
                headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                json={
                    "auth_algo": headers.get("paypal-auth-algo"),
                    "cert_url": headers.get("paypal-cert-url"),
                    "transmission_id": headers.get("paypal-transmission-id"),
                    "transmission_sig": headers.get("paypal-transmission-sig"),
                    "transmission_time": headers.get("paypal-transmission-time"),
                    "webhook_id": settings.PAYPAL_WEBHOOK_ID,
                    "webhook_event": payload,
                },
            )
        return r.is_success and r.json().get("verification_status") == "SUCCESS"
    except Exception as e:
        logger.error(f"PayPal webhook signature verification failed: {e}")
        return False


@router.post("/paypal-webhook")
async def paypal_webhook(
    request: Request,
    db: Session = Depends(get_db),
):
    """Handle PayPal subscription lifecycle webhooks for auto-renewal."""
    try:
        payload = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    event_type = payload.get("event_type", "")
    resource = payload.get("resource", {})
    logger.info(f"PayPal webhook received: {event_type}")

    # Reject unverified webhooks outright — without this, anyone who can guess or
    # observe a company_id could POST a fake event here and grant themselves a paid plan.
    if not settings.PAYPAL_WEBHOOK_ID:
        logger.warning("PAYPAL_WEBHOOK_ID not configured — ignoring webhook (cannot verify authenticity).")
        return {"received": True}
    if not await verify_paypal_webhook_signature(request, payload):
        raise HTTPException(status_code=400, detail="PayPal webhook signature verification failed")

    # Auto-renewal payment completed
    if event_type in ("BILLING.SUBSCRIPTION.RENEWED", "PAYMENT.SALE.COMPLETED"):
        subscription_id = resource.get("billing_agreement_id") or resource.get("id")
        custom_id = resource.get("custom") or resource.get("custom_id", "")

        company_id, plan = None, "basic"
        if "|" in custom_id:
            parts = custom_id.split("|", 1)
            company_id, plan = parts[0], parts[1]

        if company_id:
            transaction_id = resource.get("id", subscription_id)
            # Idempotency guard — PayPal retries webhook delivery, which must not double-count renewals.
            if db.query(Payment).filter(Payment.transaction_id == transaction_id).first():
                return {"received": True}

            company = db.query(Company).filter(Company.id == company_id).first()
            if company:
                plan_info = PLANS.get(plan, PLANS["basic"])
                amount = plan_info["price"]
                try:
                    amount = float(resource.get("amount", {}).get("total", plan_info["price"]))
                except (TypeError, ValueError):
                    pass

                payment = Payment(
                    company_id=company.id,
                    amount=amount,
                    currency="USD",
                    payment_method="paypal_subscription",
                    transaction_id=transaction_id,
                    plan=plan,
                    status="completed",
                )
                db.add(payment)
                if plan not in PAID:
                    plan = company.plan if company.plan in PAID else "starter"
                activate_plan(company, plan, "paypal", "month", datetime.utcnow() + timedelta(days=31), renews=True)
                company.paypal_subscription_id = subscription_id or company.paypal_subscription_id
                company.emails_used_this_month = 0  # Reset monthly counter on renewal
                db.commit()
                logger.info(f"PayPal auto-renewal processed for {company_id} — plan: {plan}")

    # Subscription cancelled or expired
    elif event_type in ("BILLING.SUBSCRIPTION.CANCELLED", "BILLING.SUBSCRIPTION.EXPIRED"):
        custom_id = resource.get("custom_id", "")
        company_id = custom_id.split("|")[0] if "|" in custom_id else None
        if company_id:
            company = db.query(Company).filter(Company.id == company_id).first()
            if company and company.plan not in ("free", "trial"):
                ends = company.current_period_end
                if event_type == "BILLING.SUBSCRIPTION.CANCELLED" and ends and ends > datetime.utcnow():
                    # Paid time is left: keep the plan until it runs out (the lifecycle job ends it).
                    company.cancel_at_period_end = True
                    company.canceled_at = company.canceled_at or datetime.utcnow()
                    db.commit()
                    logger.info(f"PayPal subscription cancelled — {company_id} keeps plan until {ends}")
                else:
                    name = plan_label(company.plan)
                    downgrade_to_free(company)
                    db.commit()
                    mail.notify(db, company, f"plan_ended:{resource.get('id', '')}", mail.plan_ended(company, name),
                                f"Your {name} plan has ended and your account is now on the Free plan.",
                                kind="warning", background=True)
                    logger.info(f"PayPal subscription ended — {company_id} moved to Free")

    return {"received": True}


# ─── PAYPAL ONE-TIME (Legacy + Fallback) ─────────────────────────────────────

class CreateOrderRequest(BaseModel):
    plan: str


@router.post("/create-paypal-order")
async def create_paypal_order(
    req: CreateOrderRequest,
    company: Company = Depends(get_current_company),
):
    """
    Create a PayPal v2/checkout/orders order (CAPTURE intent).
    Always uses the Orders API — never routes through billing agreements
    or subscriptions, which avoids the 'preapproved payments' hermes error.
    Frontend redirects user to approval_url; PayPal redirects back with
    ?token=ORDER_ID which the frontend sends to /capture-paypal-order.
    """
    if req.plan not in ("starter", "growth", "business"):
        raise HTTPException(status_code=400, detail="Invalid plan")
    if not settings.PAYPAL_CLIENT_ID or not settings.PAYPAL_CLIENT_SECRET:
        raise HTTPException(status_code=503, detail="PayPal is not configured.")

    plan_info = PLANS[req.plan]
    base = PAYPAL_BASE.get(settings.PAYPAL_MODE, PAYPAL_BASE["sandbox"])

    try:
        token = await get_paypal_token()
        async with httpx.AsyncClient() as client:
            r = await client.post(
                f"{base}/v2/checkout/orders",
                json={
                    "intent": "CAPTURE",
                    "purchase_units": [{
                        "amount": {"currency_code": "USD", "value": str(plan_info["price"])},
                        "description": f"Royaa {plan_info['name']} Plan — {company.name}",
                        "custom_id": f"{company.id}|{req.plan}",
                    }],
                    "application_context": {
                        "brand_name": "Royaa",
                        "locale": "en-US",
                        "shipping_preference": "NO_SHIPPING",
                        "user_action": "PAY_NOW",
                        "return_url": f"{settings.FRONTEND_URL}/billing?payment=paypal_success&plan={req.plan}",
                        "cancel_url": f"{settings.FRONTEND_URL}/billing?payment=cancelled",
                    },
                },
                headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
            )
            if not r.is_success:
                try:
                    err = r.json()
                    detail = err.get("message") or r.text
                except Exception:
                    detail = r.text
                raise HTTPException(status_code=502, detail=f"PayPal order creation failed: {detail}")
            data = r.json()

        approve_url = next((l["href"] for l in data["links"] if l["rel"] == "approve"), None)
        if not approve_url:
            raise HTTPException(status_code=502, detail="PayPal did not return an approval URL")
        return {"order_id": data["id"], "approval_url": approve_url}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"PayPal order creation failed: {e}")
        raise HTTPException(status_code=502, detail=f"PayPal error: {str(e)}")


class CaptureOrderRequest(BaseModel):
    order_id: str
    plan: str


@router.post("/capture-paypal-order")
async def capture_paypal_order(
    req: CaptureOrderRequest,
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    """
    Capture (or verify) a PayPal v2/checkout/orders payment.
    - If status is COMPLETED: already captured (JS SDK flow) — just verify & record.
    - If status is APPROVED/CREATED: needs server-side capture (redirect flow).
    Handles both flows transparently.
    """
    if req.plan not in ("starter", "growth", "business"):
        raise HTTPException(status_code=400, detail="Invalid plan")

    base = PAYPAL_BASE.get(settings.PAYPAL_MODE, PAYPAL_BASE["sandbox"])
    plan_info = PLANS[req.plan]

    try:
        token = await get_paypal_token()

        # Step 1: GET the order to check current status
        async with httpx.AsyncClient() as client:
            r_get = await client.get(
                f"{base}/v2/checkout/orders/{req.order_id}",
                headers={"Authorization": f"Bearer {token}"},
            )
            if not r_get.is_success:
                try:
                    err = r_get.json()
                    detail = err.get("message") or r_get.text
                except Exception:
                    detail = r_get.text
                raise HTTPException(status_code=502, detail=f"PayPal order lookup failed: {detail}")
            order_data = r_get.json()

        # Ownership check — the order's custom_id must match this company and plan,
        # otherwise anyone who learns an order_id could capture someone else's order onto their own account.
        expected_custom_id = f"{company.id}|{req.plan}"
        order_custom_id = next(
            (pu.get("custom_id") for pu in order_data.get("purchase_units", []) if pu.get("custom_id")),
            None,
        )
        if order_custom_id != expected_custom_id:
            raise HTTPException(status_code=403, detail="This PayPal order does not belong to your account.")

        current_status = order_data.get("status")
        logger.info(f"PayPal order {req.order_id} status before capture: {current_status}")

        if current_status == "COMPLETED":
            # Already captured (e.g. by JS SDK) — just record
            pass
        elif current_status in ("APPROVED", "CREATED"):
            # Needs server-side capture (redirect flow)
            async with httpx.AsyncClient() as client:
                r_cap = await client.post(
                    f"{base}/v2/checkout/orders/{req.order_id}/capture",
                    headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                    json={},
                )
                if not r_cap.is_success:
                    try:
                        err = r_cap.json()
                        detail = err.get("message") or r_cap.text
                    except Exception:
                        detail = r_cap.text
                    raise HTTPException(status_code=502, detail=f"PayPal capture failed: {detail}")
                cap_data = r_cap.json()
                current_status = cap_data.get("status")
            if current_status != "COMPLETED":
                raise HTTPException(
                    status_code=400,
                    detail=f"PayPal order capture result: {current_status}. Expected COMPLETED."
                )
        else:
            raise HTTPException(
                status_code=400,
                detail=f"PayPal order status is '{current_status}'. Cannot process payment."
            )

        # Idempotency guard — prevent double activation
        already = db.query(Payment).filter(Payment.transaction_id == req.order_id).first()
        if already:
            return {"message": f"Already activated — you are on the {req.plan.capitalize()} plan.", "plan": req.plan}

        payment = Payment(
            company_id=company.id,
            amount=plan_info["price"],
            currency="USD",
            payment_method="paypal",
            transaction_id=req.order_id,
            plan=req.plan,
            status="completed",
        )
        db.add(payment)
        # A one-time payment buys one month. Paying again before it ends adds a month on top.
        start = company.current_period_end if (company.plan == req.plan and company.current_period_end
                                               and company.current_period_end > datetime.utcnow()) else datetime.utcnow()
        activate_plan(company, req.plan, "paypal_once", "month", start + timedelta(days=30), renews=False)
        db.commit()
        logger.info(f"PayPal payment recorded: {req.order_id} — {company.name} → {req.plan}")
        return {
            "message": f"Payment successful! You are now on the {req.plan.capitalize()} plan.",
            "plan": req.plan,
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"PayPal capture failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))


# ─── SELF-SERVE SUBSCRIPTION MANAGEMENT ───────────────────────────────────────

CANCEL_REASONS = {"too_expensive", "not_using", "missing_feature", "ai_quality", "setup_hard", "switching", "other"}


class CancelRequest(BaseModel):
    reason: str = "other"
    feedback: str = ""


async def _paypal_cancel(subscription_id: str, reason: str) -> Optional[datetime]:
    """Stop future PayPal charges; returns when the paid period ends."""
    base = PAYPAL_BASE.get(settings.PAYPAL_MODE, PAYPAL_BASE["sandbox"])
    token = await get_paypal_token()
    async with httpx.AsyncClient(timeout=20) as client:
        info = await client.get(f"{base}/v1/billing/subscriptions/{subscription_id}",
                                headers={"Authorization": f"Bearer {token}"})
        ends = _iso(((info.json() if info.is_success else {}).get("billing_info") or {}).get("next_billing_time"))
        r = await client.post(f"{base}/v1/billing/subscriptions/{subscription_id}/cancel",
                              json={"reason": reason[:120] or "Cancelled by customer"},
                              headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
        if r.status_code not in (204, 200, 422):   # 422: already cancelled
            raise HTTPException(status_code=502, detail="PayPal did not accept the cancellation. Please try again.")
    return ends


@router.post("/cancel")
async def cancel_subscription(
    req: CancelRequest,
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    """Stop renewal at the end of the paid period. The plan keeps working until then."""
    if company.plan not in PAID and company.plan not in ("basic", "pro"):
        raise HTTPException(status_code=400, detail="You're not on a paid plan.")
    if company.cancel_at_period_end:
        return {"message": "Your plan is already set to end.", "subscription": _subscription_state(company)}

    reason = req.reason if req.reason in CANCEL_REASONS else "other"
    provider = company.billing_provider
    ends = company.current_period_end

    if provider == "stripe" and company.stripe_subscription_id:
        stripe.api_key = settings.STRIPE_SECRET_KEY
        try:
            sub = stripe.Subscription.modify(
                company.stripe_subscription_id, cancel_at_period_end=True,
                cancellation_details={"feedback": {
                    "too_expensive": "too_expensive", "not_using": "unused", "missing_feature": "missing_features",
                    "ai_quality": "low_quality", "setup_hard": "too_complex", "switching": "switched_service",
                }.get(reason, "other"), "comment": req.feedback[:500] or None},
            )
            ends = _sub_period_end(sub) or ends
        except stripe.error.StripeError as e:
            raise HTTPException(status_code=502, detail=_stripe_msg(e))
    elif provider == "paypal" and company.paypal_subscription_id:
        ends = await _paypal_cancel(company.paypal_subscription_id, reason) or ends

    if not ends or ends < datetime.utcnow():
        ends = datetime.utcnow() + timedelta(days=1)   # nothing on record: keep access for a day

    company.current_period_end = ends
    company.cancel_at_period_end = True
    company.canceled_at = datetime.utcnow()
    company.cancel_reason = reason
    company.cancel_feedback = req.feedback.strip()[:2000] or None
    db.commit()

    can_resume = provider in ("stripe", "manual")
    mail.notify(db, company, f"canceled:{ends:%Y-%m-%d}", mail.plan_canceled(company, plan_label(company.plan), can_resume),
                f"Your {plan_label(company.plan)} plan won't renew. You keep it until {ends:%b %d, %Y}.",
                kind="info", background=True)
    logger.info(f"Subscription cancelled by {company.name} ({provider}), reason={reason}, ends={ends}")
    return {"message": f"Done. You keep {plan_label(company.plan)} until {ends:%B %d, %Y}.",
            "subscription": _subscription_state(company)}


@router.post("/resume")
async def resume_subscription(
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    """Undo a cancellation before the period ends."""
    if not company.cancel_at_period_end:
        return {"message": "Your plan is already set to renew.", "subscription": _subscription_state(company)}
    if not company.current_period_end or company.current_period_end <= datetime.utcnow():
        raise HTTPException(status_code=400, detail="This plan has already ended. Choose a plan to subscribe again.")
    if company.billing_provider == "stripe" and company.stripe_subscription_id:
        stripe.api_key = settings.STRIPE_SECRET_KEY
        try:
            stripe.Subscription.modify(company.stripe_subscription_id, cancel_at_period_end=False)
        except stripe.error.StripeError as e:
            raise HTTPException(status_code=502, detail=_stripe_msg(e))
    elif company.billing_provider in ("manual", "paypal_once"):
        raise HTTPException(status_code=409, detail="This plan doesn't renew automatically. Choose a plan below to continue after it ends.")
    else:
        raise HTTPException(status_code=409, detail="PayPal can't restart a cancelled subscription. Choose a plan to subscribe again.")

    company.cancel_at_period_end = False
    company.canceled_at = None
    company.cancel_reason = None
    company.cancel_feedback = None
    db.commit()
    return {"message": f"Welcome back! {plan_label(company.plan)} will renew as usual.",
            "subscription": _subscription_state(company)}


@router.post("/portal")
def billing_portal(company: Company = Depends(get_current_company)):
    """Stripe's hosted page for updating the card and downloading invoices."""
    if not settings.STRIPE_SECRET_KEY or not company.stripe_customer_id:
        raise HTTPException(status_code=400, detail="No card on file for this account.")
    stripe.api_key = settings.STRIPE_SECRET_KEY
    try:
        session = stripe.billing_portal.Session.create(
            customer=company.stripe_customer_id,
            return_url=f"{settings.FRONTEND_URL.rstrip('/')}/?page=billing",
        )
    except stripe.error.StripeError as e:
        raise HTTPException(status_code=502, detail=_stripe_msg(e))
    return {"url": session.url}


def cancel_billing_now(company: Company) -> None:
    """Stop all future charges immediately (account deletion). Best effort: logs and continues."""
    if company.stripe_subscription_id and settings.STRIPE_SECRET_KEY:
        stripe.api_key = settings.STRIPE_SECRET_KEY
        try:
            stripe.Subscription.cancel(company.stripe_subscription_id)
        except Exception as e:
            logger.error(f"Could not cancel Stripe subscription for {company.name}: {e}")
    if company.paypal_subscription_id and settings.PAYPAL_CLIENT_ID:
        base = PAYPAL_BASE.get(settings.PAYPAL_MODE, PAYPAL_BASE["sandbox"])
        try:
            tok = httpx.post(f"{base}/v1/oauth2/token", auth=(settings.PAYPAL_CLIENT_ID, settings.PAYPAL_CLIENT_SECRET),
                             data={"grant_type": "client_credentials"}, timeout=15).json()["access_token"]
            httpx.post(f"{base}/v1/billing/subscriptions/{company.paypal_subscription_id}/cancel",
                       json={"reason": "Account deleted"}, headers={"Authorization": f"Bearer {tok}"}, timeout=15)
        except Exception as e:
            logger.error(f"Could not cancel PayPal subscription for {company.name}: {e}")
