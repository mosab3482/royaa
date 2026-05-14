from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, DeclarativeBase
from app.config import settings

engine = create_engine(
    settings.DATABASE_URL,
    # ── Connection pool ──────────────────────────────────────────
    pool_size=10,        # Keep 10 connections open permanently
    max_overflow=20,     # Allow 20 extra during traffic spikes
    pool_pre_ping=True,  # Auto-reconnect if DB dropped connection
    pool_recycle=300,    # Recycle connections every 5 min (avoids stale)
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

class Base(DeclarativeBase):
    pass

# Dependency for FastAPI routes
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
