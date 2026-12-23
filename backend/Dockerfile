FROM python:3.11-slim

WORKDIR /app

# ── System deps (for psycopg2 & cryptography) ────────────────────────────────
RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc libpq-dev \
    && rm -rf /var/lib/apt/lists/*

# ── Python deps (cached layer — only rebuilds if requirements.txt changes) ────
COPY requirements.txt .
RUN pip install --no-cache-dir --upgrade pip \
 && pip install --no-cache-dir --timeout=120 --retries=5 -r requirements.txt

# ── App code ──────────────────────────────────────────────────────────────────
COPY . .

# ── Environment ───────────────────────────────────────────────────────────────
ENV PYTHONPATH=/app \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

EXPOSE 8000

# ── Preflight, then Uvicorn with multiple workers ─────────────────────────────
# The preflight exits with a clear message when a secret is still a placeholder
# (see app/preflight.py), instead of starting workers that fail one by one.
# workers = (2 × CPU cores) + 1  →  use 3 for a typical 1-2 vCPU VPS
# --no-access-log reduces I/O overhead in production
CMD ["sh", "-c", "python -m app.preflight && exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 3 --loop uvloop --http httptools --no-access-log"]
