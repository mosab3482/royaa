from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
from app.database import engine
from app.models import Base
from app.services.scheduler import start_scheduler
from app.auth import router as auth_router
from app.admin.router import router as admin_router
from app.companies.router import router as settings_router
from app.knowledge.router import router as knowledge_router
from app.notifications.router import router as notifications_router
from app.payments.router import router as billing_router
from app.routers.emails import router as emails_router
from app.routers.stats import router as dashboard_router
from app.routers.ai_test import router as ai_router
from app.oauth.router import router as oauth_router
from app.whatsapp.router import router as whatsapp_router
from app.routers.account import router as account_router
from app.config import settings, enforce_secure_settings
from app.auth.middleware import get_current_admin
import logging

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)

scheduler_instance = None


def _add_missing_columns():
    """create_all() never alters existing tables, so add new nullable columns here."""
    from sqlalchemy import inspect, text
    wanted = {
        "emails": [("review_reason", "VARCHAR(300)")],
        "whatsapp_messages": [("review_reason", "VARCHAR(300)"), ("channel", "VARCHAR(20) DEFAULT 'whatsapp'")],
        "companies": [
            ("whatsapp_waba_id", "VARCHAR(100)"),
            ("meta_page_id", "VARCHAR(100)"),
            ("meta_page_name", "VARCHAR(200)"),
            ("meta_page_token_encrypted", "TEXT"),
            ("instagram_account_id", "VARCHAR(100)"),
            ("instagram_username", "VARCHAR(100)"),
            ("billing_provider", "VARCHAR(20)"),
            ("billing_interval", "VARCHAR(10)"),
            ("stripe_customer_id", "VARCHAR(64)"),
            ("stripe_subscription_id", "VARCHAR(64)"),
            ("paypal_subscription_id", "VARCHAR(64)"),
            ("current_period_end", "TIMESTAMP"),
            ("cancel_at_period_end", "BOOLEAN DEFAULT FALSE"),
            ("canceled_at", "TIMESTAMP"),
            ("cancel_reason", "VARCHAR(40)"),
            ("cancel_feedback", "TEXT"),
            ("payment_failed_at", "TIMESTAMP"),
            ("email_status", "VARCHAR(20)"),
            ("email_last_error", "VARCHAR(300)"),
            ("email_checked_at", "TIMESTAMP"),
            ("last_seen_at", "TIMESTAMP"),
            ("lifecycle_sent", "TEXT"),
        ],
    }
    insp = inspect(engine)
    with engine.begin() as conn:
        for table, cols in wanted.items():
            if not insp.has_table(table):
                continue
            existing = {c["name"] for c in insp.get_columns(table)}
            for name, ddl in cols:
                if name not in existing:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}"))
                    logger.info(f"DB: added column {table}.{name}")


@asynccontextmanager
async def lifespan(app: FastAPI):
    global scheduler_instance
    enforce_secure_settings(settings)   # raises in production while a secret is a placeholder
    Base.metadata.create_all(bind=engine)
    _add_missing_columns()
    logger.info("✅ Database tables created/verified.")
    scheduler_instance = start_scheduler()
    yield
    if scheduler_instance:
        scheduler_instance.shutdown()
    logger.info("🛑 Scheduler stopped.")


app = FastAPI(
    title="MailAI SaaS API",
    description="AI-powered multi-tenant email support platform",
    version="2.0.0",
    lifespan=lifespan,
)

# ── CORS ──────────────────────────────────────────────────────────────────────
origins = [
    settings.FRONTEND_URL,
    "https://royaa.site",
    "https://www.royaa.site",
    "http://localhost",
    "http://localhost:80",
    "http://localhost:3000",
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register all routers
app.include_router(auth_router)
app.include_router(admin_router)
app.include_router(settings_router)
app.include_router(knowledge_router)
app.include_router(notifications_router)
app.include_router(billing_router)
app.include_router(emails_router)
app.include_router(dashboard_router)
app.include_router(ai_router)
app.include_router(oauth_router)
app.include_router(whatsapp_router)
app.include_router(account_router)


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "MailAI SaaS v2.0"}


@app.post("/api/admin/scheduler/restart")
def restart_scheduler(admin=Depends(get_current_admin)):
    global scheduler_instance
    if scheduler_instance and scheduler_instance.running:
        scheduler_instance.shutdown()
    scheduler_instance = start_scheduler()
    if not scheduler_instance:
        return {"message": "Background jobs run in another worker process; nothing to restart here"}
    return {"message": "Scheduler restarted"}
