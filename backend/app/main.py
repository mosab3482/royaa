from fastapi import FastAPI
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
from app.config import settings
import logging

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)

scheduler_instance = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global scheduler_instance
    Base.metadata.create_all(bind=engine)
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


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "MailAI SaaS v2.0"}


@app.post("/api/admin/scheduler/restart")
def restart_scheduler():
    global scheduler_instance
    if scheduler_instance and scheduler_instance.running:
        scheduler_instance.shutdown()
    scheduler_instance = start_scheduler()
    return {"message": "Scheduler restarted"}
