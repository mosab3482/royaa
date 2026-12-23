from fastapi import APIRouter, Depends, HTTPException, Request, Header
from sqlalchemy.orm import Session
from pydantic import BaseModel
from app.database import get_db
from app.models import Company, Payment
from app.auth.middleware import get_current_company
from app.config import settings
from datetime import datetime
import httpx
import stripe
import logging

router = APIRouter(prefix="/api/billing", tags=["billing"])
logger = logging.getLogger(__name__)

PLANS = {
    "free": {
        "name": "Free", "price": 0, "emails_limit": 50, "files_limit": 1,
        "features": ["50 emails/month", "1 knowledge file", "AI auto-replies", "Email dashboard"],
    },
    "trial": {
        "name": "Free Trial", "price": 0, "emails_limit": 100, "files_limit": 1,
        "features": ["100 emails/month", "1 knowledge file", "AI auto-replies", "Email dashboard"],
    },
    "starter": {
        "name": "Starter", "price": 19, "emails_limit": 300, "files_limit": 5,
        "features": ["300 emails/month", "5 knowledge files", "AI auto-replies", "Full inbox dashboard", "Priority support", "Analytics", "WhatsApp AI Auto-Reply"],
    },
    "growth": {
        "name": "Growth", "price": 49, "emails_limit": 2000, "files_limit": 999,
        "features": ["2,000 emails/month", "Unlimited knowledge files", "AI auto-replies", "Full inbox + analytics", "24/7 priority support", "Custom AI instructions", "Reply language control", "WhatsApp AI Auto-Reply"],
    },
    "business": {
        "name": "Business", "price": 99, "emails_limit": 999999, "files_limit": 999,
        "features": ["Unlimited emails", "Everything in Growth", "Multi-user access", "API access", "Dedicated support", "SLA guarantee", "WhatsApp AI Auto-Reply"],
    },
    # ── Legacy plan names (backward compatibility) ──
    "basic": {
        "name": "Basic (Legacy)", "price": 29, "emails_limit": 500, "files_limit": 10,
        "features": ["500 emails/month", "10 knowledge files", "AI auto-replies", "Priority support", "Analytics"],
    },
    "pro": {
        "name": "Pro (Legacy)", "price": 79, "emails_limit": 999999, "files_limit": 999,
        "features": ["Unlimited emails", "Unlimited knowledge files", "AI auto-replies", "24/7 support", "Advanced analytics"],
    },
}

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
        "auto_renewal": auto_renewal,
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


# ─── STRIPE CHECKOUT (Card + Auto-Renewal) ────────────────────────────────────

class StripeCheckoutRequest(BaseModel):
    plan: str


@router.post("/create-stripe-session")
async def create_stripe_session(
    req: StripeCheckoutRequest,
    company: Company = Depends(get_current_company),
):
    """Create a Stripe Checkout session for recurring subscription."""
    if req.plan not in ("starter", "growth", "business"):
        raise HTTPException(status_code=400, detail="Invalid plan")

    if not settings.STRIPE_SECRET_KEY:
        raise HTTPException(status_code=503, detail="Stripe is not configured on this server.")

    stripe.api_key = settings.STRIPE_SECRET_KEY
    price_id = (
        settings.STRIPE_PRICE_STARTER if req.plan == "starter"
        else settings.STRIPE_PRICE_GROWTH if req.plan == "growth"
        else settings.STRIPE_PRICE_BUSINESS
    )

    if not price_id:
        raise HTTPException(
            status_code=503,
            detail=f"STRIPE_PRICE_{req.plan.upper()} is not configured. Add a recurring Price ID (price_...) to .env"
        )

    if price_id and price_id.startswith("prod_"):
        raise HTTPException(
            status_code=503,
            detail=(
                f"STRIPE_PRICE_{req.plan.upper()} is a Product ID (prod_...). "
                "You need a Price ID (price_...). "
                "Go to Stripe Dashboard → Products → click the product → "
                "copy the Price ID under 'Pricing' section."
            )
        )

    try:
        session = stripe.checkout.Session.create(
            mode="subscription",
            payment_method_types=["card"],
            line_items=[{"price": price_id, "quantity": 1}],
            success_url=f"{settings.FRONTEND_URL}/billing?payment=stripe_success&plan={req.plan}&session_id={{CHECKOUT_SESSION_ID}}",
            cancel_url=f"{settings.FRONTEND_URL}/billing?payment=cancelled",
            client_reference_id=str(company.id),
            customer_email=company.email,
            metadata={"company_id": str(company.id), "plan": req.plan},
            subscription_data={
                "metadata": {"company_id": str(company.id), "plan": req.plan}
            },
        )
        return {"session_id": session.id, "checkout_url": session.url}
    except stripe.error.StripeError as e:
        logger.error(f"Stripe error: {e}")
        raise HTTPException(status_code=502, detail=str(e.user_message))


@router.post("/confirm-stripe-payment")
async def confirm_stripe_payment(
    request: Request,
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    """Confirm a Stripe payment after successful checkout redirect."""
    data = await request.json()
    session_id = data.get("session_id")
    plan = data.get("plan")

    if not session_id or plan not in ("starter", "growth", "business"):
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

        # Idempotency guard — a page refresh or duplicate confirm call must not double-record the payment.
        already = db.query(Payment).filter(Payment.transaction_id == session_id).first()
        if already:
            return {
                "message": f"Already activated — you are on the {plan.capitalize()} plan.",
                "plan": plan,
                "auto_renewal": True,
            }

        plan_info = PLANS[plan]
        payment = Payment(
            company_id=company.id,
            amount=plan_info["price"],
            currency="USD",
            payment_method="stripe",
            transaction_id=session_id,
            plan=plan,
            status="completed",
        )
        db.add(payment)
        company.plan = plan
        company.emails_limit = plan_info["emails_limit"]
        db.commit()
        logger.info(f"Stripe payment confirmed: {session_id} — {company.name} → {plan}")
        return {
            "message": f"Subscription activated! You are now on the {plan.capitalize()} plan (auto-renews monthly).",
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

    if event["type"] == "invoice.paid":
        invoice = event["data"]["object"]
        subscription = stripe.Subscription.retrieve(invoice["subscription"])
        company_id = subscription.metadata.get("company_id")
        plan = subscription.metadata.get("plan", "basic")

        # Idempotency guard — Stripe retries webhook delivery, which must not double-charge the usage counters.
        if db.query(Payment).filter(Payment.transaction_id == invoice["id"]).first():
            return {"received": True}

        company = db.query(Company).filter(Company.id == company_id).first()
        if company:
            plan_info = PLANS.get(plan, PLANS["basic"])
            payment = Payment(
                company_id=company.id,
                amount=float(invoice["amount_paid"]) / 100,
                currency=invoice["currency"].upper(),
                payment_method="stripe",
                transaction_id=invoice["id"],
                plan=plan,
                status="completed",
            )
            db.add(payment)
            company.plan = plan
            company.emails_used_this_month = 0
            company.emails_limit = plan_info["emails_limit"]
            db.commit()
            logger.info(f"Stripe auto-renewal processed for {company.name} — plan: {plan}")

    elif event["type"] == "customer.subscription.deleted":
        subscription = event["data"]["object"]
        company_id = subscription.metadata.get("company_id")
        company = db.query(Company).filter(Company.id == company_id).first()
        if company:
            # Downgrade to the perpetual Free plan, not "trial" — a paying customer's original
            # 14-day trial window has almost certainly already elapsed, so setting plan="trial"
            # would make trial_expired=True and lock them out entirely via the 402 auth gate.
            company.plan = "free"
            company.emails_limit = PLANS["free"]["emails_limit"]
            db.commit()
            logger.info(f"Stripe subscription cancelled for {company.name} — downgraded to free")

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
        company.plan = req.plan
        company.emails_limit = plan_info["emails_limit"]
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
                company.plan = plan
                company.emails_used_this_month = 0  # Reset monthly counter on renewal
                company.emails_limit = plan_info["emails_limit"]
                db.commit()
                logger.info(f"PayPal auto-renewal processed for {company_id} — plan: {plan}")

    # Subscription cancelled or expired
    elif event_type in ("BILLING.SUBSCRIPTION.CANCELLED", "BILLING.SUBSCRIPTION.EXPIRED"):
        custom_id = resource.get("custom_id", "")
        company_id = custom_id.split("|")[0] if "|" in custom_id else None
        if company_id:
            company = db.query(Company).filter(Company.id == company_id).first()
            if company:
                # Downgrade to the perpetual Free plan, not "trial" — a paying customer's original
                # 14-day trial window has almost certainly already elapsed, so setting plan="trial"
                # would make trial_expired=True and lock them out entirely via the 402 auth gate.
                company.plan = "free"
                company.emails_limit = PLANS["free"]["emails_limit"]
                db.commit()
                logger.info(f"PayPal subscription cancelled — {company_id} downgraded to free")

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
        company.plan = req.plan
        company.emails_limit = plan_info["emails_limit"]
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
