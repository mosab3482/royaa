# MailAI SaaS — Complete Setup Guide

## ✅ Current Status: FULLY OPERATIONAL

All services are running. Last verified: 2026-05-09

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────┐
│                      NGINX :80                       │
│              (Frontend + API Proxy)                  │
└──────────────┬──────────────────────────────────────┘
               │
    ┌──────────┴──────────┐
    │                     │
┌───▼──────┐      ┌───────▼────────┐     ┌────────────┐
│ Frontend │      │  FastAPI :8000 │────►│ PostgreSQL │
│  (HTML)  │      │   (API + AI)   │     │  :5432     │
└──────────┘      └───────┬────────┘     └────────────┘
                          │
                  ┌───────▼────────┐
                  │  APScheduler   │
                  │ (IMAP Polling  │
                  │  Every 60s)    │
                  └────────────────┘
```

---

## 🚀 Quick Start

```bash
# Start everything
docker compose up -d --build

# Check status
docker compose ps

# View logs
docker logs mailai_api -f

# Health check
curl http://localhost:8000/api/health
```

---

## 🔑 Environment Variables (.env)

| Variable | Status | Description |
|---|---|---|
| `GROQ_API_KEY` | ✅ Set | LLaMA 3.3 70B AI |
| `ENCRYPTION_KEY` | ✅ Set | Fernet key for passwords |
| `SECRET_KEY` | ✅ Set | JWT signing |
| `GOOGLE_CLIENT_ID` | ✅ Set | Gmail OAuth |
| `GOOGLE_CLIENT_SECRET` | ✅ Set | Gmail OAuth |
| `MICROSOFT_CLIENT_ID` | ✅ Set | Outlook OAuth |
| `MICROSOFT_CLIENT_SECRET` | ✅ Set | Outlook OAuth |
| `PAYPAL_CLIENT_ID` | ✅ Set | PayPal Sandbox |
| `PAYPAL_PLAN_BASIC` | ✅ Set | $29/mo plan |
| `PAYPAL_PLAN_PRO` | ✅ Set | $79/mo plan |
| `STRIPE_SECRET_KEY` | ✅ Set | Stripe test |
| `STRIPE_PRICE_BASIC` | ✅ Set | $29/mo price |
| `STRIPE_PRICE_PRO` | ✅ Set | $79/mo price |
| `SYSTEM_SMTP_*` | ✅ Set | Verification emails |
| `YAHOO_CLIENT_ID` | ❌ Empty | Yahoo OAuth (optional) |
| `STRIPE_WEBHOOK_SECRET` | ❌ Empty | Add for production |

---

## 📡 Complete API Reference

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

---

## 🤖 AI Pipeline

```
New Email Arrives (via IMAP polling every 60s)
         │
         ▼
 Detect Language (Arabic/English/French)
         │
         ▼
 Load Company Knowledge Base (full text, up to 80k chars)
         │
         ▼
 Generate Reply (LLaMA 3.3 70B via Groq API)
   → Returns: reply text + confidence (0-100) + category
         │
         ▼
 Apply Threshold Logic:
   confidence ≥ threshold (80%) → Auto-send via SMTP
   confidence 40-79% → Hold for human review
   confidence < 40% → Escalate
```

---

## 📧 Email Connection Methods

### Method 1: OAuth (Recommended — No password stored)
- Gmail → Connect Gmail button → Google OAuth → XOAUTH2 IMAP/SMTP
- Outlook → Connect Outlook → Microsoft OAuth → XOAUTH2 IMAP/SMTP
- Tokens are encrypted and stored in DB; refresh automatically

### Method 2: Manual (App Passwords)
- Gmail: Enable 2FA → Generate App Password → Enter in settings
- Yahoo: Account Security → App Passwords → Generate
- Any IMAP server: Enter host/user/password directly

---

## 💳 Billing Plans

| Plan | Price | Emails/Month | KB Files |
|---|---|---|---|
| Free Trial | $0 / 14 days | 100 | 1 |
| Basic | $29/month | 500 | 10 |
| Pro | $79/month | Unlimited | Unlimited |

Both Stripe (card) and PayPal (subscription) auto-renew monthly.
Monthly email counter resets automatically on the 1st of each month.

---

## 🛠️ Production Checklist

- [ ] Change `PAYPAL_MODE=sandbox` → `live`
- [ ] Add real PayPal Live Client ID/Secret
- [ ] Set `STRIPE_WEBHOOK_SECRET` (from Stripe dashboard)
- [ ] Set strong `SECRET_KEY` (min 32 chars, random)
- [ ] Set `FRONTEND_URL` to your real domain
- [ ] Add OAuth redirect URIs in Google/Microsoft console
- [ ] Configure HTTPS (nginx SSL)
- [ ] Set up database backups
