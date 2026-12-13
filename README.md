<div align="center">

# 📬 Royaa — AI Email Auto-Responder (MailAI SaaS)

**A multi-tenant SaaS that reads a company's inbox, drafts replies with an LLM grounded in the company's own documents, and sends them automatically or routes them to a human — based on confidence.**

![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![Python](https://img.shields.io/badge/Python_3-3776AB?logo=python&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![React](https://img.shields.io/badge/React_19-61DAFB?logo=react&logoColor=black)
![Groq](https://img.shields.io/badge/Groq_LLaMA_3.3-F55036)
![Stripe](https://img.shields.io/badge/Stripe-635BFF?logo=stripe&logoColor=white)
![PayPal](https://img.shields.io/badge/PayPal-003087?logo=paypal&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)


[![CI](https://github.com/mosab3482/mailai-saas/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/mosab3482/mailai-saas/actions/workflows/ci.yml)
</div>

## Overview

Support inboxes are full of repetitive questions. Royaa connects to a company's Gmail / Outlook (or any IMAP mailbox), classifies each incoming email, drafts a reply from the company's **own knowledge base** (PDF, DOCX, XLSX, TXT), and then decides what to do based on the model's confidence:

| Confidence | Action |
|---|---|
| ≥ threshold (default 80%) | Reply is sent automatically |
| 40 – 79% | Held for human review (edit, then send) |
| < 40% | Escalated to a human |

Each company is an isolated tenant with its own mailbox, knowledge base, settings, billing plan and notifications.

## Features

- **Gmail & Outlook OAuth** (XOAUTH2 IMAP/SMTP, encrypted tokens with auto-refresh) plus manual IMAP/SMTP with app passwords
- **Knowledge-base grounded replies** — upload PDF / DOCX / XLSX / TXT; text is extracted and injected into the prompt
- **Language detection** — replies in the sender's language (Arabic, English, French), with Arabic RTL support
- **Confidence-based routing** — auto-send, human review or escalation
- **Dashboard & inbox** — stats and charts, filter, edit AI reply, send, escalate
- **Subscriptions** — Stripe and PayPal with auto-renewal, webhooks, trial limits and monthly usage reset
- **Email verification (OTP), password reset, social sign-in**
- **Admin panel**, in-app notifications and a WhatsApp integration module
- **Security** — bcrypt passwords, JWT, Fernet-encrypted credentials and OAuth tokens

## Architecture

```mermaid
flowchart LR
    U[Browser<br/>React + Vite] -->|HTTPS| N[Nginx]
    N --> A[FastAPI]
    A --> DB[(PostgreSQL)]
    S[APScheduler<br/>poll every 60s] --> IMAP[Gmail / Outlook / IMAP]
    S --> AI[AI service<br/>Groq LLaMA 3.3 70B]
    KB[(Company knowledge base)] --> AI
    AI --> D{Confidence}
    D -->|high| SMTP[Send via SMTP / OAuth]
    D -->|medium| R[Human review queue]
    D -->|low| E[Escalate]
    A <--> P[Stripe · PayPal]
    A <--> O[Google · Microsoft OAuth]
```

## AI Pipeline

```
Incoming email (IMAP poll) → detect language → load company knowledge base
  → LLaMA 3.3 70B (Groq) → reply + confidence (0-100) + category
  → apply threshold → auto-send | human review | escalate
```

## Tech Stack

| Area | Tools |
|---|---|
| Backend | Python, FastAPI, SQLAlchemy 2, Pydantic v2, APScheduler |
| AI | Groq API (LLaMA 3.3 70B), langdetect |
| Data | PostgreSQL 15 |
| Frontend | React 19, Vite, React Router, Chart.js |
| Payments | Stripe, PayPal subscriptions |
| Auth / security | JWT, bcrypt, Fernet encryption, OAuth 2.0 |
| Infra | Docker Compose, Nginx |

## Getting Started

```bash
git clone https://github.com/mosab3482/mailai-saas.git
cd mailai-saas
cp .env.example .env        # fill in your own keys (never commit .env)
docker compose up -d --build

curl http://localhost:8000/api/health
```

Generate the secrets you need:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"                          # SECRET_KEY / ADMIN_SECRET_KEY
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"   # ENCRYPTION_KEY
```

### Environment variables

See [`.env.example`](.env.example) for the full list. Main groups:

| Group | Variables |
|---|---|
| Core | `DATABASE_URL`, `SECRET_KEY`, `ADMIN_SECRET_KEY`, `ENCRYPTION_KEY`, `FRONTEND_URL` |
| AI | `GROQ_API_KEY` |
| WhatsApp | `WHATSAPP_VERIFY_TOKEN` (required; must match the token entered in the Meta portal) |
| OAuth | `GOOGLE_CLIENT_ID/SECRET`, `MICROSOFT_CLIENT_ID/SECRET` |
| Billing | `STRIPE_*`, `PAYPAL_*` |
| System email | `SYSTEM_SMTP_*` |

> ⚠️ Never commit real keys. Use `.env` locally (git-ignored) and your host's secret manager in production.

## API Reference

Interactive docs are served by FastAPI at `/docs` when the API is running.


### Auth
| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/register` | Create account + send verification email |
| POST | `/api/auth/login` | Login with email/password |
| POST | `/api/auth/verify-email` | Verify OTP code |
| POST | `/api/auth/resend-verification` | Resend OTP |
| POST | `/api/auth/forgot-password` | Send reset link |
| POST | `/api/auth/reset-password` | Reset with token |
| GET | `/api/auth/me` | Get current company profile |

### OAuth (Email Connection + Social Login)
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/oauth/providers` | List configured providers |
| GET | `/api/oauth/{provider}/authorize` | Connect email (dashboard) |
| GET | `/api/oauth/{provider}/authorize-social` | Social login (register page) |
| GET | `/api/oauth/{provider}/callback` | OAuth callback handler |
| DELETE | `/api/oauth/disconnect` | Disconnect email OAuth |

### Dashboard & Inbox
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/dashboard/stats` | Full dashboard stats |
| GET | `/api/emails` | List emails (paginated, filterable) |
| GET | `/api/emails/{id}` | Get email + replies |
| PATCH | `/api/emails/{id}/reply` | Update/edit reply |
| POST | `/api/emails/{id}/send` | Send reply via SMTP |
| POST | `/api/emails/{id}/escalate` | Escalate to human |
| DELETE | `/api/emails/{id}` | Delete email |

### Knowledge Base
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/knowledge-base` | List files + sizes |
| POST | `/api/knowledge-base/upload` | Upload PDF/DOCX/XLSX/TXT |
| GET | `/api/knowledge-base/{id}` | Get full file content |
| DELETE | `/api/knowledge-base/{id}` | Delete file |

### AI
| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/ai/test-reply` | Test AI reply (onboarding) |
| GET | `/api/ai/kb-debug` | Debug what AI sees from KB |
| GET | `/api/ai/kb-preview` | Full KB text preview |

### Settings
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/settings` | Get all settings |
| PUT | `/api/settings/profile` | Update company profile |
| PUT | `/api/settings/email-connection` | Save IMAP/SMTP (manual) |
| POST | `/api/settings/test-connection` | Test IMAP connection |
| PUT | `/api/settings/ai-config` | Update AI config |
| POST | `/api/settings/complete-onboarding` | Mark onboarding done |

### Billing
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/billing` | Get plan + payment history |
| POST | `/api/billing/create-stripe-session` | Stripe checkout (auto-renewal) |
| POST | `/api/billing/confirm-stripe-payment` | Confirm after redirect |
| POST | `/api/billing/stripe-webhook` | Stripe renewal webhook |
| POST | `/api/billing/create-paypal-subscription` | PayPal subscription |
| POST | `/api/billing/activate-paypal-subscription` | Activate after approval |
| POST | `/api/billing/paypal-webhook` | PayPal renewal webhook |

### Notifications
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/notifications` | List notifications |
| PATCH | `/api/notifications/read-all` | Mark all as read |

## Email Connection Methods

### Method 1: OAuth (Recommended — No password stored)
- Gmail → Connect Gmail button → Google OAuth → XOAUTH2 IMAP/SMTP
- Outlook → Connect Outlook → Microsoft OAuth → XOAUTH2 IMAP/SMTP
- Tokens are encrypted and stored in DB; refresh automatically

### Method 2: Manual (App Passwords)
- Gmail: Enable 2FA → Generate App Password → Enter in settings
- Yahoo: Account Security → App Passwords → Generate
- Any IMAP server: Enter host/user/password directly

## Billing Plans

| Plan | Price | Emails/Month | KB Files |
|---|---|---|---|
| Free Trial | $0 / 14 days | 100 | 1 |
| Basic | $29/month | 500 | 10 |
| Pro | $79/month | Unlimited | Unlimited |

Both Stripe (card) and PayPal (subscription) auto-renew monthly.
Monthly email counter resets automatically on the 1st of each month.

## Tests

```bash
cd backend
pip install -r requirements.txt pytest httpx
pytest
```

Tests cover language detection, credential encryption and WhatsApp webhook verification. CI also builds the React frontend.

## Production checklist

- [ ] `PAYPAL_MODE=live` with live credentials
- [ ] `STRIPE_WEBHOOK_SECRET` configured
- [ ] Strong random `SECRET_KEY` / `ADMIN_SECRET_KEY` / `ENCRYPTION_KEY`
- [ ] `FRONTEND_URL` and OAuth redirect URIs set to the real domain
- [ ] HTTPS (nginx + TLS) and database backups

## Author

Built by [Mosab Mohammed Alawad](https://github.com/mosab3482) · [LinkedIn](https://www.linkedin.com/in/mosab3482/)
