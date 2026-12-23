"""
OAuth 2.0 Email Provider Integration
Supports: Gmail (Google), Outlook/Hotmail (Microsoft), Yahoo Mail

Flow:
  1. Frontend calls GET /api/oauth/{provider}/authorize → gets redirect URL
  2. User logs in at provider → provider redirects to /api/oauth/{provider}/callback
  3. Backend exchanges code for tokens, stores encrypted refresh_token in DB
  4. Scheduler uses stored tokens to fetch/send emails via API (no IMAP password needed)

Production note:
  Set OAUTH_REDIRECT_BASE in .env to your public domain (e.g. https://royaa.site)
  This ensures the redirect_uri matches EXACTLY what is registered in Azure / Google Cloud.
"""
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import Company
from app.auth.middleware import get_current_company, get_current_admin
from app.config import settings
from app.utils.encryption import encrypt, decrypt
import httpx
import logging
import json
import secrets
from datetime import datetime, timedelta
from jose import jwt, JWTError

router = APIRouter(prefix="/api/oauth", tags=["oauth"])
logger = logging.getLogger(__name__)

# ─── Provider configs ─────────────────────────────────────────────────────────

PROVIDERS = {
    "google": {
        "name": "Gmail",
        "icon": "https://upload.wikimedia.org/wikipedia/commons/7/7e/Gmail_icon_%282020%29.svg",
        "auth_url": "https://accounts.google.com/o/oauth2/v2/auth",
        "token_url": "https://oauth2.googleapis.com/token",
        # https://mail.google.com/ is required for IMAP XOAUTH2.
        # gmail.readonly / gmail.send only work with the Gmail REST API, not IMAP.
        "scopes": [
            "https://mail.google.com/",          # Full Gmail access via IMAP + SMTP XOAUTH2
            "https://www.googleapis.com/auth/userinfo.email",  # To get user's email address
        ],
        "client_id": lambda: settings.GOOGLE_CLIENT_ID,
        "client_secret": lambda: settings.GOOGLE_CLIENT_SECRET,
        "imap_host": "imap.gmail.com",
        "smtp_host": "smtp.gmail.com",
    },
    "microsoft": {
        "name": "Outlook / Hotmail",
        "icon": "https://upload.wikimedia.org/wikipedia/commons/d/df/Microsoft_Office_Outlook_%282018%E2%80%93present%29.svg",
        "auth_url": f"https://login.microsoftonline.com/{settings.MICROSOFT_TENANT}/oauth2/v2.0/authorize",
        "token_url": f"https://login.microsoftonline.com/{settings.MICROSOFT_TENANT}/oauth2/v2.0/token",
        "scopes": [
            "offline_access",
            "https://outlook.office.com/IMAP.AccessAsUser.All",
            "https://outlook.office.com/SMTP.Send",
            "User.Read",
        ],
        "client_id": lambda: settings.MICROSOFT_CLIENT_ID,
        "client_secret": lambda: settings.MICROSOFT_CLIENT_SECRET,
        "imap_host": "outlook.office365.com",
        "smtp_host": "smtp.office365.com",
    },
    "yahoo": {
        "name": "Yahoo Mail",
        "icon": "https://upload.wikimedia.org/wikipedia/commons/8/8f/Yahoo%21_Mail_icon_%282013%29.png",
        "auth_url": "https://api.login.yahoo.com/oauth2/request_auth",
        "token_url": "https://api.login.yahoo.com/oauth2/get_token",
        # Yahoo requires full scope URIs — mail-r = read mail, mail-w = write/send mail
        "scopes": ["openid", "mail-r", "mail-w"],
        "client_id": lambda: settings.YAHOO_CLIENT_ID,
        "client_secret": lambda: settings.YAHOO_CLIENT_SECRET,
        "imap_host": "imap.mail.yahoo.com",
        "smtp_host": "smtp.mail.yahoo.com",
    },
}


def get_redirect_uri(provider: str) -> str:
    """Returns the OAuth callback URL — must match EXACTLY what is registered in the provider's app.

    Priority:
      1. OAUTH_REDIRECT_BASE env var  →  e.g. https://royaa.site
         (set this in production — callback goes through nginx which proxies /api/ to backend)
      2. FRONTEND_URL contains localhost/127.0.0.1 → dev mode, swap port 80 → 8000
      3. Fallback: use FRONTEND_URL as-is (nginx proxies /api/ transparently)
    """
    # ── Priority 1: explicit production override ──────────────────────────────
    redirect_base = getattr(settings, "OAUTH_REDIRECT_BASE", "").rstrip("/")
    if redirect_base:
        uri = f"{redirect_base}/api/oauth/{provider}/callback"
        logger.info(f"OAuth redirect_uri ({provider}) [OAUTH_REDIRECT_BASE]: {uri}")
        return uri

    base = settings.FRONTEND_URL.rstrip("/")

    # ── Priority 2: local development (localhost / 127.0.0.1) ────────────────
    is_local = (
        "localhost" in base or
        "127.0.0.1" in base
    )
    if is_local:
        # nginx runs on :80, FastAPI backend on :8000
        if ":80" in base:
            backend_base = base.replace(":80", ":8000")
        else:
            backend_base = base + ":8000"
        uri = f"{backend_base}/api/oauth/{provider}/callback"
        logger.info(f"OAuth redirect_uri ({provider}) [local]: {uri}")
        return uri

    # ── Priority 3: production without OAUTH_REDIRECT_BASE ───────────────────
    # nginx proxies /api/ to backend — use FRONTEND_URL directly
    uri = f"{base}/api/oauth/{provider}/callback"
    logger.info(f"OAuth redirect_uri ({provider}) [prod fallback]: {uri}")
    return uri


# ─── Signed OAuth state ───────────────────────────────────────────────────────
# The state round-trips through the provider. Signing it (and expiring it after 15 minutes) stops
# anyone from forging a callback that attaches their mailbox to another account, or logs a victim
# into the attacker's account.

def _make_state(purpose: str, provider: str, company_id: str | None = None) -> str:
    data = {"purpose": purpose, "p": provider, "n": secrets.token_urlsafe(8),
            "exp": datetime.utcnow() + timedelta(minutes=15)}
    if company_id:
        data["cid"] = str(company_id)
    return jwt.encode(data, settings.SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def _read_state(state: str, provider: str) -> dict | None:
    try:
        data = jwt.decode(state, settings.SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
    except JWTError:
        return None
    return data if data.get("p") == provider and data.get("purpose") in ("connect", "social") else None


def _fail(reason: str) -> RedirectResponse:
    return RedirectResponse(url=f"{settings.FRONTEND_URL}/?oauth=error&reason={reason}")


# ─── GET /api/oauth/providers ─────────────────────────────────────────────────

@router.get("/providers")
def list_providers():
    """Return which OAuth providers are configured."""
    result = {}
    for key, p in PROVIDERS.items():
        client_id = p["client_id"]()
        result[key] = {
            "name": p["name"],
            "icon": p["icon"],
            "configured": bool(client_id),
        }
    return result


@router.get("/debug")
def oauth_debug(admin=Depends(get_current_admin)):
    """
    ⚙️ Diagnostic endpoint (admin token required).
    Shows the EXACT redirect_uri that will be sent to each OAuth provider.
    Open in browser: http://localhost:8000/api/oauth/debug

    The value shown under each provider's 'redirect_uri' MUST be registered
    verbatim in Azure Portal / Google Cloud Console.
    """
    result = {
        "FRONTEND_URL": settings.FRONTEND_URL,
        "OAUTH_REDIRECT_BASE": getattr(settings, "OAUTH_REDIRECT_BASE", "(not set)"),
        "providers": {},
    }
    for key in PROVIDERS:
        uri = get_redirect_uri(key)
        result["providers"][key] = {
            "redirect_uri": uri,
            "client_id_set": bool(PROVIDERS[key]["client_id"]()),
            "client_secret_set": bool(PROVIDERS[key]["client_secret"]()),
        }
    return result


# ─── GET /api/oauth/{provider}/authorize ──────────────────────────────────────

@router.get("/{provider}/authorize")
def authorize(
    provider: str,
    request: Request,
    company: Company = Depends(get_current_company),
):
    """Generate OAuth authorization URL for the given provider."""
    if provider not in PROVIDERS:
        raise HTTPException(status_code=400, detail=f"Unknown provider: {provider}")

    p = PROVIDERS[provider]
    client_id = p["client_id"]()
    if not client_id:
        raise HTTPException(
            status_code=503,
            detail=f"{p['name']} OAuth is not configured. Add {provider.upper()}_CLIENT_ID to .env"
        )

    scopes = " ".join(p["scopes"])
    redirect_uri = get_redirect_uri(provider)

    # Signed, short-lived state: says which account to update and can't be forged
    state = _make_state("connect", provider, company.id)

    params = {
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": scopes,
        "state": state,
    }

    # Google-specific params for offline access + refresh token
    if provider == "google":
        params["access_type"] = "offline"
        params["prompt"] = "consent"            # always returns a refresh token
        params["include_granted_scopes"] = "true"
    if provider == "microsoft":
        params["prompt"] = "select_account"

    # Yahoo requires nonce for OpenID Connect
    if provider == "yahoo":
        import secrets
        params["nonce"] = secrets.token_urlsafe(16)
        params["response_type"] = "code"

    query = "&".join(f"{k}={httpx.QueryParams({k: v})[k]}" for k, v in params.items())
    auth_url = f"{p['auth_url']}?{query}"

    return {"auth_url": auth_url, "provider": provider, "provider_name": p["name"]}


@router.get("/{provider}/authorize-social")
def authorize_social(provider: str):
    """Generate OAuth URL for social login from register page (no auth required).
    
    Uses minimal scopes (email + profile only) — no Gmail access.
    This avoids the 'app not verified' warning for basic sign-in.
    """
    if provider not in PROVIDERS:
        raise HTTPException(status_code=400, detail=f"Unknown provider: {provider}")

    p = PROVIDERS[provider]
    client_id = p["client_id"]()
    if not client_id:
        raise HTTPException(
            status_code=503,
            detail=f"{p['name']} OAuth is not configured. Add {provider.upper()}_CLIENT_ID to .env"
        )

    # ── Use MINIMAL scopes for social login (avoids Google verification warning) ──
    if provider == "google":
        # Only request email + profile — no Gmail access needed for login
        scopes = "openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile"
    elif provider == "microsoft":
        scopes = "openid profile email User.Read offline_access"
    else:
        scopes = " ".join(p["scopes"])

    redirect_uri = get_redirect_uri(provider)
    state = _make_state("social", provider)

    params = {
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": scopes,
        "state": state,
    }
    if provider == "google":
        params["access_type"] = "offline"
        params["prompt"] = "select_account"
    if provider == "yahoo":
        import secrets
        params["nonce"] = secrets.token_urlsafe(16)

    query = "&".join(f"{k}={httpx.QueryParams({k: v})[k]}" for k, v in params.items())
    auth_url = f"{p['auth_url']}?{query}"
    return {"auth_url": auth_url, "provider": provider}


# ─── GET /api/oauth/{provider}/callback ───────────────────────────────────────

@router.get("/{provider}/callback")
async def callback(
    provider: str,
    code: str = "",
    state: str = "",
    error: str = "",
    db: Session = Depends(get_db),
):
    """Handle OAuth callback from provider, exchange code for tokens."""
    if error:
        return RedirectResponse(
            url=f"{settings.FRONTEND_URL}/?oauth=error&reason={error}"
        )

    if provider not in PROVIDERS:
        return RedirectResponse(
            url=f"{settings.FRONTEND_URL}/?oauth=error&reason=unknown_provider"
        )

    data = _read_state(state, provider)
    if not data:
        return _fail("invalid_state")
    is_social_login = data["purpose"] == "social"
    company = None
    if not is_social_login:
        company = db.query(Company).filter(Company.id == data.get("cid")).first()
        if not company:
            return _fail("company_not_found")
    if not code:
        return _fail("missing_code")

    p = PROVIDERS[provider]
    redirect_uri = get_redirect_uri(provider)

    # Exchange authorization code for tokens
    # NOTE: Microsoft requires application/x-www-form-urlencoded AND scope in token exchange
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            post_data = {
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": redirect_uri,
                "client_id": p["client_id"](),
                "client_secret": p["client_secret"](),
                # Microsoft AADSTS70011: scope is required in token exchange too
                "scope": " ".join(p["scopes"]),
            }
            r = await client.post(
                p["token_url"],
                data=post_data,
                headers={
                    "Content-Type": "application/x-www-form-urlencoded",
                    "Accept": "application/json",
                },
            )
            logger.info(f"Token exchange response ({provider}): status={r.status_code}")
            if not r.is_success:
                err_body = r.text[:600]
                logger.error(f"Token exchange failed ({provider}) [{r.status_code}]: {err_body}")
                return RedirectResponse(
                    url=f"{settings.FRONTEND_URL}/?oauth=error&reason=token_exchange_failed&detail={r.status_code}"
                )
            tokens = r.json()

    except httpx.TimeoutException:
        logger.error(f"OAuth token exchange timed out ({provider})")
        return RedirectResponse(
            url=f"{settings.FRONTEND_URL}/?oauth=error&reason=timeout"
        )
    except Exception as e:
        logger.error(f"OAuth token exchange exception ({provider}): {type(e).__name__}: {e}")
        return RedirectResponse(
            url=f"{settings.FRONTEND_URL}/?oauth=error&reason=token_exchange_failed"
        )

    access_token = tokens.get("access_token", "")
    refresh_token = tokens.get("refresh_token", "")

    # Get user email + profile from provider
    user_info = await get_user_info(provider, access_token)
    email_address = user_info.get("email", "")
    display_name = user_info.get("name", "")
    social_id = user_info.get("id", "")

    if not email_address:
        return RedirectResponse(
            url=f"{settings.FRONTEND_URL}/?oauth=error&reason=could_not_get_email"
        )

    # ── SOCIAL LOGIN FLOW (from register page) ────────────────────────────
    if is_social_login:
        from app.auth.jwt import create_company_token, hash_password
        import secrets as _secrets

        id_field = "google_id" if provider == "google" else "microsoft_id" if provider == "microsoft" else None

        # Find by social ID first, then by email — but only link to an existing account when the
        # provider vouches for the address. Microsoft's `mail` can be set by any tenant admin, so a
        # Microsoft sign-in never takes over a password account by email alone.
        existing = None
        if id_field and social_id:
            existing = db.query(Company).filter(getattr(Company, id_field) == social_id).first()
        if not existing:
            by_email = db.query(Company).filter(Company.email == email_address).first()
            if by_email:
                if provider == "google" and user_info.get("verified") and id_field and social_id:
                    setattr(by_email, id_field, social_id)
                    by_email.email_verified = True
                    db.commit()
                    existing = by_email
                else:
                    return _fail("account_exists")

        if not existing:
            # Auto-create account
            from app.models import Company as _Company
            existing = _Company(
                name=display_name or email_address.split("@")[0],
                email=email_address,
                password_hash=hash_password(_secrets.token_urlsafe(24)),
                email_verified=True,
                **({id_field: social_id} if id_field and social_id else {}),
            )
            db.add(existing)
            db.commit()
            db.refresh(existing)
            from app.services.lifecycle import send_welcome
            send_welcome(db, existing)

        jwt_token = create_company_token(existing.id)
        logger.info(f"Social login: {existing.name} via {provider} ({email_address})")
        # The session token goes in the URL fragment: browsers never send it to a server or
        # put it in a Referer header, unlike a query string.
        frag = httpx.QueryParams({
            "social_token": jwt_token, "social_email": email_address, "social_name": existing.name,
            "onboarding": "1" if not existing.onboarding_complete else "0", "provider": provider,
        })
        return RedirectResponse(url=f"{settings.FRONTEND_URL.rstrip('/')}/#{frag}")

    # ── EMAIL CONNECTION FLOW (from dashboard settings) ────────────────────
    if provider in ("google", "microsoft") and not refresh_token:
        # Without a refresh token the connection would silently die within the hour.
        return _fail("no_refresh_token")
    # Store encrypted tokens in company record
    token_data = json.dumps({
        "provider": provider,
        "access_token": access_token,
        "refresh_token": refresh_token,
        "email": email_address,
        "token_type": tokens.get("token_type", "Bearer"),
        "expires_in": tokens.get("expires_in", 3600),
    })

    company.imap_host = p["imap_host"]
    company.imap_user = email_address
    company.smtp_host = p["smtp_host"]
    company.smtp_user = email_address
    company.imap_password_encrypted = encrypt(token_data)
    company.smtp_password_encrypted = encrypt(token_data)
    company.email_connected = True
    company.oauth_provider = provider
    company.email_status, company.email_last_error = "ok", None

    db.commit()
    logger.info(f"OAuth email connected: {company.name} via {provider} ({email_address})")

    return RedirectResponse(
        url=f"{settings.FRONTEND_URL}/?" + str(httpx.QueryParams({"oauth": "success", "provider": p["name"], "email": email_address}))
    )


async def get_user_info(provider: str, access_token: str) -> dict:
    """Fetch authenticated user's id, name, and email from provider API."""
    try:
        async with httpx.AsyncClient() as client:
            if provider == "google":
                r = await client.get(
                    "https://www.googleapis.com/oauth2/v2/userinfo",
                    headers={"Authorization": f"Bearer {access_token}"},
                )
                r.raise_for_status()
                d = r.json()
                return {"id": d.get("id",""), "email": d.get("email",""), "name": d.get("name",""),
                        "verified": bool(d.get("verified_email"))}

            elif provider == "microsoft":
                r = await client.get(
                    "https://graph.microsoft.com/v1.0/me",
                    headers={"Authorization": f"Bearer {access_token}"},
                )
                r.raise_for_status()
                d = r.json()
                return {
                    "id": d.get("id",""),
                    "email": d.get("mail") or d.get("userPrincipalName",""),
                    "name": d.get("displayName",""),
                }

            elif provider == "yahoo":
                try:
                    r = await client.get(
                        "https://api.login.yahoo.com/openid/v1/userinfo",
                        headers={"Authorization": f"Bearer {access_token}"},
                    )
                    r.raise_for_status()
                    d = r.json()
                    return {
                        "id": d.get("sub",""),
                        "email": d.get("email","") or d.get("preferred_username",""),
                        "name": d.get("name",""),
                    }
                except Exception:
                    r2 = await client.get(
                        "https://social.yahooapis.com/v1/user/me/profile?format=json",
                        headers={"Authorization": f"Bearer {access_token}"},
                    )
                    r2.raise_for_status()
                    d2 = r2.json().get("profile", {})
                    emails = d2.get("emails", [])
                    email = next((e["handle"] for e in emails if e.get("primary")), "")
                    return {"id": d2.get("guid",""), "email": email, "name": d2.get("nickname","")}

    except Exception as e:
        logger.error(f"Failed to get user info from {provider}: {e}")
    return {"id":"", "email":"", "name":""}


# Keep backward compat alias
async def get_user_email(provider: str, access_token: str) -> str:
    info = await get_user_info(provider, access_token)
    return info.get("email", "")


# ─── DELETE /api/oauth/disconnect ─────────────────────────────────────────────

@router.delete("/disconnect")
def disconnect_oauth(
    company: Company = Depends(get_current_company),
    db: Session = Depends(get_db),
):
    """Disconnect the inbox — revokes Google's grant when there is one, then clears stored credentials."""
    if company.oauth_provider == "google" and company.imap_password_encrypted:
        try:
            token = json.loads(decrypt(company.imap_password_encrypted)).get("refresh_token")
            if token:
                httpx.post("https://oauth2.googleapis.com/revoke", data={"token": token}, timeout=8)
        except Exception as e:
            logger.info(f"Google revoke skipped: {e}")
    company.email_status = None
    company.email_last_error = None
    company.imap_host = None
    company.imap_user = None
    company.imap_password_encrypted = None
    company.smtp_host = None
    company.smtp_user = None
    company.smtp_password_encrypted = None
    company.email_connected = False
    if hasattr(company, "oauth_provider"):
        company.oauth_provider = None
    db.commit()
    return {"message": "Email OAuth disconnected successfully"}
