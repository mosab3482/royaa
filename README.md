<div align="center">

<img src="branding/royaa-icon.svg" alt="Royaa" width="88" height="88">

# Royaa

**AI customer replies for email, WhatsApp, Messenger and Instagram, written from your own knowledge base.**

<p dir="rtl">ردود ذكية على عملائك في البريد وواتساب وماسنجر وإنستغرام، بالعربية والإنجليزية والفرنسية.</p>

[![CI](https://github.com/mosab3482/royaa/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/mosab3482/royaa/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/Python-3.11-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15-4169E1?logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)
![Stripe](https://img.shields.io/badge/Stripe-635BFF?logo=stripe&logoColor=white)
![PayPal](https://img.shields.io/badge/PayPal-003087?logo=paypal&logoColor=white)

[Features](#features) · [Screenshots](#screenshots) · [How it works](#how-it-works) · [Quick start](#quick-start) · [Configuration](#configuration) · [Going live](#going-live) · [API](#api-overview)

<img src="docs/screenshots/dashboard.jpg" alt="Royaa dashboard" width="900">

</div>

---

## Overview

Small businesses answer the same questions all day: prices, delivery times, opening hours, order changes, often in more than one language and on more than one app. **Royaa** is a multi-tenant SaaS that connects to a business's inbox and messaging channels, drafts each reply from that business's own documents, and then either sends it or holds it for review, depending on how confident the AI is and the reply mode the owner chose.

Each company is an isolated workspace with its own channels, knowledge base, reply settings, plan, usage and notifications. A separate admin console runs the platform: accounts, revenue, AI providers and system email.

## Features

### Channels
- **Email**: one-click **Gmail** and **Outlook** sign-in (OAuth 2.0, XOAUTH2 IMAP/SMTP, refresh tokens encrypted and renewed automatically), or any IMAP/SMTP mailbox with an app password, checked before it is saved.
- **WhatsApp Cloud API**: one-click **Embedded Signup** when a Meta app is configured, otherwise a guided manual setup.
- **Messenger and Instagram** DMs through a connected Facebook Page.
- **Inbox health**: when a mailbox stops accepting the saved login, the owner gets an in-app alert and an email with a reconnect button.

### AI replies
- Replies grounded in the company's **knowledge base**: PDF, DOCX, XLSX and TXT. Large knowledge bases are trimmed to the most relevant passages.
- **Arabic, English and French**: the sender's language is detected; owners can force a reply language and add custom instructions.
- **Pluggable providers**: Groq, Google Gemini, Anthropic and DeepSeek. The admin picks the active provider, a fallback and the model, and can test the connection. Keys are stored encrypted.
- **Failure alerts**: the admin is emailed after repeated consecutive provider failures, and the alert clears on the next success.

### Review and routing
| Reply mode | Behaviour |
|---|---|
| **Smart Auto** | Sends replies the AI is confident about; everything else waits for review |
| **Full Auto** | Sends every reply except escalations |
| **Review All** | Nothing is sent without the owner's approval |

Messages scored below 40% confidence are always escalated to a human, whatever the mode. The inbox lets owners edit, regenerate, send, escalate or delete each draft. Once a workspace reaches its monthly limit, new messages are kept for review instead of being dropped.

### Billing and subscriptions
- **Stripe** Checkout subscriptions (monthly or yearly, promotion codes), **prorated** upgrades and downgrades on the existing subscription, and the Stripe **Customer Portal** for cards and invoices.
- **PayPal** subscriptions, plus a one-time payment that buys 30 days.
- **Cancel at period end** with a short reason survey and a targeted alternative (a cheaper plan, help with setup or the knowledge base), plus one-click **resume** before the period ends.
- **Webhooks** keep plans in sync: `invoice.paid`, `invoice.payment_failed`, `customer.subscription.updated` and `customer.subscription.deleted`.
- An expired trial moves to the **Free plan** instead of locking the account.

### Activation and lifecycle
- An onboarding flow, a four-step setup checklist and a **"Try the AI"** box for testing replies before connecting a channel.
- A context-aware banner: payment failed, inbox disconnected, cancellation scheduled, usage at 80%, trial days left.
- Lifecycle emails sent once each: welcome, trial ending, trial ended, usage warning, plan ended and billing notices.

### Admin console
- **Overview**: MRR, revenue collected, trial-to-paid rate, 30-day churn, active accounts, the activation funnel, cancellation reasons, 30-day sign-ups and plan mix.
- **Needs attention**: failed payments, disconnected inboxes and trials ending soon, each one click from a filtered list.
- **Companies**: server-side search, plan and status filters, CSV export, and a per-company panel to grant a plan for N months, extend a trial, change the monthly limit, reset usage, suspend or delete.
- **Payments** approval, in-app **announcements** by plan, **AI provider** routing and **system SMTP** settings.

## Screenshots

| Landing page | Inbox review |
|---|---|
| <img src="docs/screenshots/landing.jpg" alt="Landing page" width="440"> | <img src="docs/screenshots/inbox-review.jpg" alt="Reviewing an AI draft in Arabic" width="440"> |
| **Billing** | **Admin console** |
| <img src="docs/screenshots/billing.jpg" alt="Billing and plans" width="440"> | <img src="docs/screenshots/admin-overview.jpg" alt="Admin overview" width="440"> |

<sub>Screenshots use fictional demo data.</sub>

## How it works

```mermaid
flowchart LR
    subgraph Channels
        E["Email<br/>Gmail · Outlook · IMAP"]
        W[WhatsApp]
        M[Messenger]
        I[Instagram]
    end
    E -->|polled every 60 s| P[Message pipeline]
    W & M & I -->|Meta webhook| P
    P --> L[Detect language]
    L --> K[Select relevant knowledge]
    K --> AI["Active AI provider<br/>(fallback on failure)"]
    AI --> C{"Confidence<br/>+ reply mode"}
    C -->|confident| S[Send automatically]
    C -->|unsure| R[Review queue]
    C -->|below 40%| X[Escalate to a human]
```

### Subscription lifecycle

```mermaid
stateDiagram-v2
    [*] --> Trial: sign up (14 days of Pro, no card)
    Trial --> Paid: choose a plan
    Trial --> Free: trial ends
    Paid --> Cancelling: cancel (access kept)
    Cancelling --> Paid: resume
    Cancelling --> Free: period ends
    Paid --> PaymentFailed: card declined
    PaymentFailed --> Paid: payment recovered
    PaymentFailed --> Free: retries exhausted
    Free --> Paid: upgrade
```

## Architecture

```mermaid
flowchart TB
    B["Browser<br/>React 19 + Vite"] --> N["Nginx<br/>TLS · static files"]
    N -->|/api| A["FastAPI<br/>Uvicorn workers"]
    A --> DB[(PostgreSQL)]
    A --- J["Background jobs (APScheduler, one worker)<br/>inbox polling · lifecycle emails · monthly reset"]
    A <--> PAY[Stripe · PayPal]
    A <--> OA[Google · Microsoft OAuth]
    A <--> META[Meta Graph API]
    A <--> LLM[Groq · Gemini · Anthropic · DeepSeek]
    A --> MAIL[System SMTP]
```

| Area | Tools |
|---|---|
| Backend | Python 3.11, FastAPI, SQLAlchemy 2, Pydantic v2, APScheduler, Uvicorn |
| AI | Groq, Google Gemini, Anthropic, DeepSeek; langdetect |
| Data | PostgreSQL 15 (SQLite works for local development and tests) |
| Frontend | React 19, Vite 8, Chart.js |
| Payments | Stripe (Checkout, Billing, Customer Portal), PayPal |
| Channels | IMAP/SMTP with XOAUTH2, Meta Graph API (WhatsApp, Messenger, Instagram) |
| Security | bcrypt, JWT, Fernet encryption, signed OAuth state, webhook signature checks |
| Infrastructure | Docker Compose, Nginx, Let's Encrypt, GitHub Actions |

## Plans

| Plan | Price | AI messages / month | Knowledge files | Channels |
|---|---|---|---|---|
| Free | $0 | 50 | 1 | Email |
| Free trial | $0 for 14 days | 200 | 5 | Every channel |
| Starter | $9 / month | 500 | 5 | Email, WhatsApp |
| **Pro** | **$24 / month** | 2,500 | Unlimited | Email, WhatsApp, Messenger, Instagram |
| Business | $59 / month | 10,000 | Unlimited | Everything in Pro |

Yearly prices are $90, $240 and $590 (two months free). Plans are defined in [`backend/app/payments/router.py`](backend/app/payments/router.py); charges use the Stripe and PayPal price IDs you configure. Usage resets on the 1st of each month.

## Quick start

**Requirements:** Docker with Compose, Node.js 22 or later (to build the frontend).

```bash
git clone https://github.com/mosab3482/royaa.git
cd royaa
cp .env.example .env            # then fill in your own values; never commit .env

# Build the frontend once: the Nginx container serves frontend-react/dist
cd frontend-react && npm ci && npm run build && cd ..

docker compose up -d --build
curl http://localhost:8000/api/health
```

Open <http://localhost>. Generate the secrets with:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"                               # SECRET_KEY, ADMIN_SECRET_KEY
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"   # ENCRYPTION_KEY
```

The API refuses to start while any of these is still a placeholder: the container exits and its log (`docker compose logs api`) names the setting to fix. For a throwaway local run, `ENVIRONMENT=development` turns this into a warning.

Create the first admin account, then sign in at `/admin`:

```bash
curl -X POST http://localhost:8000/api/admin/create-first-admin \
  -H "Content-Type: application/json" \
  -d '{"email": "admin@example.com", "password": "<strong password>", "secret": "<ADMIN_SECRET_KEY>"}'
```

### Local development

```bash
# Backend (http://localhost:8000, interactive docs at /docs)
cd backend
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp ../.env.example .env                                # settings are read from backend/.env
# For a quick local run, set ENVIRONMENT=development and DATABASE_URL=sqlite:///./royaa.db
uvicorn app.main:app --reload

# Frontend (http://localhost:5173; /api is proxied to port 8000)
cd frontend-react
npm install
npm run dev
```

## Configuration

Every setting is documented in [`.env.example`](.env.example). System SMTP and AI provider keys can also be set from the admin console, where they take precedence over the environment.

| Group | Variables | Notes |
|---|---|---|
| Core | `ENVIRONMENT`, `DATABASE_URL`, `POSTGRES_PASSWORD`, `SECRET_KEY`, `ADMIN_SECRET_KEY`, `ENCRYPTION_KEY`, `FRONTEND_URL`, `POLL_INTERVAL` | `ENVIRONMENT=production` (default) requires real secrets; `ENCRYPTION_KEY` must stay the same across restarts |
| AI | `GROQ_API_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `DEEPSEEK_API_KEY` | Optional here: keys saved in **Admin → AI providers** win |
| Stripe | `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_*`, `STRIPE_PRICE_*_YEARLY` | Use `price_…` IDs; yearly prices are optional |
| PayPal | `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_MODE`, `PAYPAL_WEBHOOK_ID`, `PAYPAL_PLAN_*` | Without `PAYPAL_WEBHOOK_ID`, webhooks are ignored |
| Mailbox OAuth | `GOOGLE_CLIENT_ID/SECRET`, `MICROSOFT_CLIENT_ID/SECRET`, `OAUTH_REDIRECT_BASE` | Sign-in buttons only appear when configured |
| Meta | `WHATSAPP_VERIFY_TOKEN`, `META_APP_ID`, `META_APP_SECRET`, `META_ES_CONFIG_ID`, `META_PAGES_CONFIG_ID`, `META_GRAPH_VERSION` | `META_APP_SECRET` also verifies webhook signatures |
| System email | `SYSTEM_SMTP_HOST`, `SYSTEM_SMTP_PORT`, `SYSTEM_SMTP_USER`, `SYSTEM_SMTP_PASSWORD` | Verification codes, lifecycle and billing emails |

### Integration endpoints

| Service | Set this up | Value |
|---|---|---|
| Stripe webhook | Developers → Webhooks | `https://<domain>/api/billing/stripe-webhook` with the four events listed above |
| Stripe portal | Settings → Billing → Customer portal | Turn it on; under retries, choose "cancel the subscription" when all retries fail |
| PayPal webhook | developer.paypal.com → your app → Webhooks | `https://<domain>/api/billing/paypal-webhook` |
| Google OAuth | Cloud Console → Credentials → OAuth client (Web) | Redirect URI `https://<domain>/api/oauth/google/callback` |
| Microsoft OAuth | Azure → App registrations | Redirect URI `https://<domain>/api/oauth/microsoft/callback`; permissions `IMAP.AccessAsUser.All`, `SMTP.Send`, `offline_access` |
| Meta webhook | Meta app → Webhooks (WhatsApp, Messenger, Instagram) | `https://<domain>/api/whatsapp/webhook`, verify token = `WHATSAPP_VERIFY_TOKEN` |

Signed in as an admin, `GET /api/oauth/debug` shows the exact redirect URIs the server expects.

## Going live

- [ ] Set real values for `SECRET_KEY`, `ADMIN_SECRET_KEY`, `ENCRYPTION_KEY` and `POSTGRES_PASSWORD`, and keep `ENVIRONMENT=production`, which refuses to start on placeholder secrets.
- [ ] Serve over HTTPS: `docker-compose.production.yml` and `nginx.production.conf` expect Let's Encrypt certificates in `/etc/letsencrypt`.
- [ ] Create Stripe prices ($9, $24 and $59 monthly, and the yearly ones if offered), add the webhook and enable the Customer Portal.
- [ ] Switch PayPal to `PAYPAL_MODE=live` with live plans and a webhook ID.
- [ ] **Gmail:** the `https://mail.google.com/` scope is restricted. In Testing mode only listed test users can connect, and their tokens expire after 7 days. Public launch needs Google's verification and a CASA security assessment.
- [ ] **Meta:** register the app as a Tech Provider and complete App Review for the WhatsApp, Messenger and Instagram permissions.
- [ ] Use AI provider plans that don't train on API data, as the privacy policy promises (Google's Limited Use policy requires this for Gmail data).
- [ ] Configure system SMTP, database backups and monitoring; have a lawyer review `privacy.html` and `terms.html`.

## Testing

```bash
cd backend
pip install -r requirements.txt pytest httpx
pytest -q
```

The tests cover language detection, credential encryption, WhatsApp webhook verification and the production secret checks. On every push and pull request, [GitHub Actions](.github/workflows/ci.yml) runs them and builds the frontend.

## Security and privacy

- Passwords hashed with **bcrypt**; JWTs for companies and admins with separate secrets.
- In production the API **refuses to start** with placeholder or short secrets, and the first admin can't be created while `ADMIN_SECRET_KEY` is weak.
- Mailbox passwords, OAuth refresh tokens, Meta tokens and AI keys encrypted at rest with **Fernet**.
- OAuth `state` is signed and bound to the provider; webhooks are verified (Stripe signatures, PayPal webhook ID, Meta `X-Hub-Signature-256` when `META_APP_SECRET` is set, constant-time verify token).
- OAuth diagnostics and scheduler controls are admin-only; knowledge-base debugging and connection tests require a signed-in user.
- Customers can disconnect channels, cancel, and **delete their account and data** themselves from Settings.
- Public [privacy policy](frontend-react/public/privacy.html) and [terms of service](frontend-react/public/terms.html), including the Google API Limited Use disclosure and Meta data-deletion instructions.

## API overview

Interactive documentation is served at `/docs` while the API is running. Main groups:

| Prefix | Purpose |
|---|---|
| `/api/auth` | Register, log in, email verification, password reset |
| `/api/account` | Account summary, Try the AI, change password, delete account |
| `/api/settings` | Workspace profile, mailbox connection and test, AI settings, onboarding |
| `/api/oauth` | Gmail and Outlook sign-in, callback, disconnect |
| `/api/emails` | Inbox: list, view, edit, regenerate, send, escalate, delete |
| `/api/whatsapp` | WhatsApp, Messenger and Instagram: setup, Embedded Signup, pages, messages, webhook |
| `/api/knowledge-base` | Upload, list, view and delete knowledge files |
| `/api/billing` | Plans, Stripe and PayPal checkout, cancel, resume, customer portal, webhooks |
| `/api/dashboard`, `/api/notifications` | Dashboard statistics, in-app notifications |
| `/api/admin` | Stats, companies, CSV export, payments, announcements, AI providers, system settings |

## Project structure

```
royaa/
├── backend/
│   ├── app/
│   │   ├── admin/          # admin console API
│   │   ├── auth/           # sign-up, login, JWT, email verification
│   │   ├── companies/      # workspace settings and mailbox connection
│   │   ├── knowledge/      # knowledge base uploads and text extraction
│   │   ├── notifications/  # in-app notifications
│   │   ├── oauth/          # Gmail and Outlook sign-in
│   │   ├── payments/       # plans, Stripe, PayPal, cancel and resume, webhooks
│   │   ├── routers/        # inbox, dashboard, account, AI test
│   │   ├── services/       # AI providers, IMAP/SMTP, scheduler, lifecycle, system emails
│   │   ├── utils/          # encryption, language detection
│   │   ├── whatsapp/       # WhatsApp, Messenger and Instagram (Meta Graph API)
│   │   ├── config.py       # settings read from the environment
│   │   ├── models.py       # SQLAlchemy models
│   │   └── main.py         # FastAPI app and startup
│   ├── tests/
│   └── Dockerfile
├── frontend-react/
│   ├── public/             # privacy.html, terms.html, icons
│   └── src/                # pages, components, shared helpers
├── branding/               # logo and icon sources
├── docs/screenshots/
├── docker-compose.yml              # local stack
├── docker-compose.production.yml   # production stack with TLS
├── nginx.conf / nginx.production.conf
└── .env.example
```

## Author

Built by [Mosab Mohammed Alawad](https://github.com/mosab3482) · [LinkedIn](https://www.linkedin.com/in/mosab3482/)
