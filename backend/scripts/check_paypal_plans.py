#!/usr/bin/env python3
"""
PayPal Plan Diagnostic & Activation Script
Run from the project root: python backend/scripts/check_paypal_plans.py
"""
import os, sys, httpx
from dotenv import load_dotenv

load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), "../../.env"))

CLIENT_ID     = os.getenv("PAYPAL_CLIENT_ID", "")
CLIENT_SECRET = os.getenv("PAYPAL_CLIENT_SECRET", "")
MODE          = os.getenv("PAYPAL_MODE", "sandbox")
PLAN_BASIC    = os.getenv("PAYPAL_PLAN_BASIC", "")
PLAN_PRO      = os.getenv("PAYPAL_PLAN_PRO", "")

BASE = "https://api-m.sandbox.paypal.com" if MODE == "sandbox" else "https://api-m.paypal.com"

def get_token():
    r = httpx.post(
        f"{BASE}/v1/oauth2/token",
        auth=(CLIENT_ID, CLIENT_SECRET),
        data={"grant_type": "client_credentials"},
        headers={"Accept": "application/json"},
    )
    r.raise_for_status()
    return r.json()["access_token"]

def check_plan(token, plan_id, label):
    print(f"\n── {label} ({plan_id}) ──")
    r = httpx.get(
        f"{BASE}/v1/billing/plans/{plan_id}",
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
    )
    if r.status_code == 404:
        print(f"  ❌ Plan NOT FOUND — the ID in .env is wrong or belongs to a different sandbox account")
        return None
    r.raise_for_status()
    data = r.json()
    status = data.get("status", "UNKNOWN")
    name   = data.get("name", "?")
    print(f"  Name  : {name}")
    print(f"  Status: {status}")

    billing = data.get("billing_cycles", [{}])
    for cycle in billing:
        freq  = cycle.get("frequency", {})
        price = cycle.get("pricing_scheme", {}).get("fixed_price", {})
        print(f"  Cycle : {freq.get('interval_count',1)} {freq.get('interval_unit','?')}  @ "
              f"{price.get('currency_code','?')} {price.get('value','?')}")

    if status == "INACTIVE":
        print(f"  ⚠️  Plan is INACTIVE — activating now…")
        act = httpx.post(
            f"{BASE}/v1/billing/plans/{plan_id}/activate",
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        )
        if act.status_code in (200, 204):
            print(f"  ✅ Plan activated successfully!")
        else:
            print(f"  ❌ Activation failed: {act.status_code} — {act.text}")
    elif status == "ACTIVE":
        print(f"  ✅ Plan is ACTIVE — ready to accept subscriptions")
    else:
        print(f"  ⚠️  Unexpected status: {status}")

    return data

def main():
    print("=" * 55)
    print(" PayPal Plan Diagnostic Tool")
    print(f" Mode: {MODE.upper()}")
    print("=" * 55)

    if not CLIENT_ID or not CLIENT_SECRET:
        print("❌ PAYPAL_CLIENT_ID or PAYPAL_CLIENT_SECRET not set in .env")
        sys.exit(1)

    print("\nAuthenticating with PayPal…")
    try:
        token = get_token()
        print("✅ Authentication successful")
    except Exception as e:
        print(f"❌ Auth failed: {e}")
        sys.exit(1)

    if not PLAN_BASIC:
        print("\n⚠️  PAYPAL_PLAN_BASIC is empty in .env")
    else:
        check_plan(token, PLAN_BASIC, "Basic Plan ($29/mo)")

    if not PLAN_PRO:
        print("\n⚠️  PAYPAL_PLAN_PRO is empty in .env")
    else:
        check_plan(token, PLAN_PRO, "Pro Plan ($79/mo)")

    print("\n" + "=" * 55)
    print(" Done. Fix any ❌ issues above before testing payments.")
    print("=" * 55)

if __name__ == "__main__":
    main()
