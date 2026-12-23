import logging
import os
from pydantic_settings import BaseSettings

logger = logging.getLogger(__name__)

class Settings(BaseSettings):
    # Database
    DATABASE_URL: str = "postgresql://mailai:password@postgres:5432/mailai"

    # AI providers. Optional: keys saved in the admin console take precedence.
    # Pick the active and fallback provider in Admin → AI providers.
    GROQ_API_KEY: str = ""        # free tier  - https://console.groq.com/keys
    GEMINI_API_KEY: str = ""      # free tier  - https://aistudio.google.com/app/apikey
    ANTHROPIC_API_KEY: str = ""   # paid, cheap (Claude Haiku) - https://platform.claude.com/settings/keys
    DEEPSEEK_API_KEY: str = ""    # paid, cheap - https://platform.deepseek.com/api_keys

    # Polling interval in seconds
    POLL_INTERVAL: int = 60

    # "production" (the default) refuses to start while a secret below is a placeholder.
    # Set "development" or "test" to only log warnings on a local machine.
    ENVIRONMENT: str = "production"

    # JWT secrets
    SECRET_KEY: str = "changeme-company-secret-key-min-32-chars"
    ADMIN_SECRET_KEY: str = "changeme-admin-secret-key-min-32-chars"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_DAYS: int = 7

    # Fernet encryption key for IMAP/SMTP passwords
    ENCRYPTION_KEY: str = ""  # base64-encoded 32-byte key

    # PayPal
    PAYPAL_CLIENT_ID: str = ""
    PAYPAL_CLIENT_SECRET: str = ""
    PAYPAL_MODE: str = "sandbox"  # sandbox or live
    # PayPal recurring billing plan IDs (for auto-renewal subscriptions)
    # Create these at: developer.paypal.com → My Apps → Sandbox → Products → Plans
    PAYPAL_PLAN_STARTER:  str = ""   # monthly recurring plan ID for Starter ($9/mo)
    PAYPAL_PLAN_GROWTH:   str = ""   # monthly recurring plan ID for Growth ($24/mo, shown as Pro)
    PAYPAL_PLAN_BUSINESS: str = ""   # monthly recurring plan ID for Business ($59/mo)
    # ── Legacy aliases (keep for backward compatibility) ──
    PAYPAL_PLAN_BASIC: str = ""   # old Basic ($29/mo)
    PAYPAL_PLAN_PRO:   str = ""   # old Pro ($79/mo)
    # Webhook ID from developer.paypal.com → My Apps → your app → Webhooks.
    # Required to verify that /api/billing/paypal-webhook calls actually came from PayPal.
    PAYPAL_WEBHOOK_ID: str = ""

    # Stripe (for card payments with auto-renewal)
    STRIPE_SECRET_KEY: str = ""
    STRIPE_PUBLISHABLE_KEY: str = ""
    STRIPE_WEBHOOK_SECRET: str = ""
    # Create these in Stripe dashboard → Products → Prices
    STRIPE_PRICE_STARTER:  str = ""   # monthly recurring price ID for Starter plan
    STRIPE_PRICE_GROWTH:   str = ""   # monthly recurring price ID for Growth plan
    STRIPE_PRICE_BUSINESS: str = ""   # monthly recurring price ID for Business plan
    # Optional yearly prices (2 months free: $90 / $240 / $590). The yearly toggle appears once all three are set.
    STRIPE_PRICE_STARTER_YEARLY:  str = ""
    STRIPE_PRICE_GROWTH_YEARLY:   str = ""
    STRIPE_PRICE_BUSINESS_YEARLY: str = ""
    # ── Legacy aliases ──
    STRIPE_PRICE_BASIC: str = ""   # old Basic plan price ID
    STRIPE_PRICE_PRO:   str = ""   # old Pro plan price ID

    # Meta (WhatsApp Embedded Signup, Messenger, Instagram). All optional:
    # without META_APP_ID + META_APP_SECRET only the manual WhatsApp connection is offered.
    META_APP_ID: str = ""
    META_APP_SECRET: str = ""            # also used to verify webhook signatures
    META_ES_CONFIG_ID: str = ""          # Facebook Login for Business config, "Embedded Signup" variation
    META_PAGES_CONFIG_ID: str = ""       # optional Login for Business config for Messenger/Instagram
    META_GRAPH_VERSION: str = "v27.0"

    # System SMTP (for sending trial warning emails)
    SYSTEM_SMTP_HOST: str = "smtp.gmail.com"
    SYSTEM_SMTP_PORT: int = 465
    SYSTEM_SMTP_USER: str = ""
    SYSTEM_SMTP_PASSWORD: str = ""

    # Frontend URL for CORS
    FRONTEND_URL: str = "http://localhost:80"

    # ── OAuth 2.0 for email providers ──────────────────────────────────────
    # Google (Gmail) — https://console.cloud.google.com/
    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""

    # Microsoft (Outlook/Hotmail) — https://portal.azure.com/
    MICROSOFT_CLIENT_ID: str = ""
    MICROSOFT_CLIENT_SECRET: str = ""
    MICROSOFT_TENANT: str = "common"  # "common" allows personal + work accounts

    # Yahoo Mail — https://developer.yahoo.com/
    YAHOO_CLIENT_ID: str = ""
    YAHOO_CLIENT_SECRET: str = ""

    # OAuth redirect base URL (PRODUCTION ONLY)
    # Set to your public domain, e.g. https://royaa.site
    # This overrides the auto-detected callback URL.
    # Must match EXACTLY what is registered in Azure Portal / Google Cloud Console.
    # Leave empty in development (auto-detection handles localhost).
    OAUTH_REDIRECT_BASE: str = ""

    # File upload limits
    MAX_FILE_SIZE_MB: int = 5
    MAX_FILES_PER_COMPANY: int = 10

    # WhatsApp Business API (Meta Cloud API)
    # Set WHATSAPP_VERIFY_TOKEN to a long random string — enter the SAME string
    # in the Meta Developer Portal → WhatsApp → Configuration → Webhook → Verify Token
    WHATSAPP_VERIFY_TOKEN: str = ""  # required for webhook verification; no default on purpose

    class Config:
        env_file = ".env"

settings = Settings()


MIN_SECRET_LENGTH = 32
NON_PRODUCTION = ("development", "dev", "local", "test")
GENERATE_HINT = (
    'python -c "import secrets; print(secrets.token_urlsafe(48))" for SECRET_KEY and ADMIN_SECRET_KEY, '
    'python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())" for ENCRYPTION_KEY'
)


def is_weak_secret(value: str) -> bool:
    """A secret is weak when it is short or still a placeholder such as "changeme" or "change_me_..."."""
    value = (value or "").strip()
    normalized = value.lower().replace("_", "").replace("-", "")
    return len(value) < MIN_SECRET_LENGTH or "changeme" in normalized


def secret_problems(cfg: "Settings") -> list[str]:
    """Every reason the configured secrets are unsafe to run with, one sentence each."""
    problems = []
    for name in ("SECRET_KEY", "ADMIN_SECRET_KEY"):
        if is_weak_secret(getattr(cfg, name)):
            problems.append(f"{name} is a placeholder or shorter than {MIN_SECRET_LENGTH} characters")
    if not cfg.ENCRYPTION_KEY:
        problems.append("ENCRYPTION_KEY is empty")
    else:
        from cryptography.fernet import Fernet
        try:
            Fernet(cfg.ENCRYPTION_KEY.encode())
        except Exception:
            problems.append("ENCRYPTION_KEY is not a valid Fernet key")
    return problems


def is_production(cfg: "Settings") -> bool:
    return cfg.ENVIRONMENT.strip().lower() not in NON_PRODUCTION


def enforce_secure_settings(cfg: "Settings") -> None:
    """
    Refuse to run in production with placeholder or weak secrets: anyone who knows the
    default could forge sign-in tokens or create an admin account. Outside production,
    log the same problems as warnings so local development keeps working.
    """
    if cfg.SECRET_KEY and cfg.SECRET_KEY == cfg.ADMIN_SECRET_KEY:
        logger.warning("SECRET_KEY and ADMIN_SECRET_KEY are identical; use two different random values.")
    problems = secret_problems(cfg)
    if not problems:
        return
    if is_production(cfg):
        raise RuntimeError(
            "Refusing to start with unsafe secrets: " + "; ".join(problems) + ". "
            f"Generate new values with {GENERATE_HINT}. "
            "For local development only, set ENVIRONMENT=development."
        )
    for problem in problems:
        logger.warning("%s. Allowed only because ENVIRONMENT=%s; never deploy like this.", problem, cfg.ENVIRONMENT)
