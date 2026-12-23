"""
Account emails Royaa sends to its own customers: welcome, trial and plan changes, usage, payment and
inbox problems. These are service messages tied to the account; marketing never goes through here.

Every message is sent at most once per key (see `once`), in Arabic or English to match the
company's reply language, with one clear button.
"""
from __future__ import annotations

import json
import logging
import smtplib
import ssl
import threading
from datetime import datetime
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
from html import escape

from app.config import settings

logger = logging.getLogger(__name__)

BRAND = "#0f5f4d"


# ─── Sending ──────────────────────────────────────────────────────────────────

def _smtp_settings() -> dict:
    """Admin-saved SMTP settings win over .env."""
    from app.database import SessionLocal
    from app.models import SystemSetting
    db = SessionLocal()
    try:
        rows = {r.key: r.value for r in db.query(SystemSetting).filter(SystemSetting.key.like("smtp_%")).all()}
    finally:
        db.close()
    return {
        "host": rows.get("smtp_host") or settings.SYSTEM_SMTP_HOST,
        "port": int(rows.get("smtp_port") or settings.SYSTEM_SMTP_PORT or 465),
        "user": rows.get("smtp_user") or settings.SYSTEM_SMTP_USER,
        "password": rows.get("smtp_password") or settings.SYSTEM_SMTP_PASSWORD,
    }


def send_system_email(to: str, subject: str, html: str, text: str = "") -> bool:
    """Send one message from Royaa's own mailbox. Returns False when it could not be sent."""
    cfg = _smtp_settings()
    if not cfg["user"] or not cfg["password"] or not to:
        logger.warning("System SMTP not configured, skipping email: %s", subject)
        return False

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = f"Royaa <{cfg['user']}>"
    msg["To"] = to
    msg["Date"] = formatdate(localtime=False)
    msg["Message-ID"] = make_msgid(domain=cfg["user"].split("@")[-1] or "royaa.site")
    msg["Auto-Submitted"] = "auto-generated"
    msg.set_content(text or _strip(html))
    msg.add_alternative(html, subtype="html")

    try:
        ctx = ssl.create_default_context()
        if cfg["port"] == 465:
            with smtplib.SMTP_SSL(cfg["host"], 465, context=ctx, timeout=20) as s:
                s.login(cfg["user"], cfg["password"])
                s.send_message(msg)
        else:
            with smtplib.SMTP(cfg["host"], cfg["port"], timeout=20) as s:
                s.starttls(context=ctx)
                s.login(cfg["user"], cfg["password"])
                s.send_message(msg)
        logger.info("System email sent to %s: %s", to, subject)
        return True
    except Exception as e:
        logger.error("System email to %s failed: %s", to, e)
        return False


def send_async(to: str, subject: str, html: str, text: str = "") -> None:
    """Fire-and-forget, so a slow mail server never holds up an API response."""
    threading.Thread(target=send_system_email, args=(to, subject, html, text), daemon=True).start()


def _strip(html: str) -> str:
    import re
    t = re.sub(r"<br\s*/?>|</p>|</h1>|</li>", "\n", html)
    t = re.sub(r"<[^>]+>", "", t)
    return re.sub(r"\n{3,}", "\n\n", t).strip()


# ─── Once-only bookkeeping ────────────────────────────────────────────────────

def _sent_map(company) -> dict:
    try:
        return json.loads(company.lifecycle_sent or "{}")
    except (ValueError, TypeError):
        return {}


def was_sent(company, key: str) -> bool:
    return key in _sent_map(company)


def mark_sent(company, key: str) -> None:
    m = _sent_map(company)
    m[key] = datetime.utcnow().isoformat(timespec="seconds")
    company.lifecycle_sent = json.dumps(m)


def clear_sent(company, *keys: str) -> None:
    m = _sent_map(company)
    for k in keys:
        m.pop(k, None)
    company.lifecycle_sent = json.dumps(m)


# ─── Layout ───────────────────────────────────────────────────────────────────

def lang_of(company) -> str:
    return "en" if (company.default_language or "ar") in ("en", "fr") else "ar"


def app_link(page: str = "") -> str:
    base = settings.FRONTEND_URL.rstrip("/")
    return f"{base}/?page={page}" if page else f"{base}/"


def _layout(lang: str, preheader: str, heading: str, paragraphs: list[str], cta: tuple[str, str] | None, foot: str = "") -> str:
    rtl = lang == "ar"
    d, align = ("rtl", "right") if rtl else ("ltr", "left")
    font = "Tahoma, Arial, sans-serif" if rtl else "-apple-system, Segoe UI, Roboto, Arial, sans-serif"
    body = "".join(f'<p style="margin:0 0 14px;line-height:1.7">{p}</p>' for p in paragraphs)
    button = ""
    if cta:
        label, url = cta
        button = (
            f'<p style="margin:24px 0 8px"><a href="{escape(url)}" '
            f'style="background:{BRAND};color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;'
            f'font-weight:600;display:inline-block">{escape(label)}</a></p>'
        )
    note = f'<p style="margin:18px 0 0;color:#6b7570;font-size:13px;line-height:1.6">{foot}</p>' if foot else ""
    footer = ("رسالة خدمة من رؤية بخصوص حسابك." if rtl else "A service message from Royaa about your account.")
    return f"""<!DOCTYPE html><html lang="{lang}" dir="{d}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;background:#f4f6f5;font-family:{font};color:#16201c">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">{escape(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:16px;border:1px solid #e3e8e5">
<tr><td dir="{d}" style="padding:28px 30px;text-align:{align}">
<div style="font-weight:700;font-size:18px;color:{BRAND};margin-bottom:18px">Royaa</div>
<h1 style="font-size:21px;margin:0 0 16px;line-height:1.4">{heading}</h1>
{body}{button}{note}
</td></tr></table>
<p style="color:#8a948f;font-size:12px;margin:14px 0 0">{footer}</p>
</td></tr></table></body></html>"""


def _fmt_date(dt: datetime | None, lang: str) -> str:
    if not dt:
        return ""
    if lang == "ar":
        months = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"]
        return f"{dt.day} {months[dt.month - 1]} {dt.year}"
    return f"{dt.strftime('%B')} {dt.day}, {dt.year}"


def _name(company) -> str:
    return escape((company.name or "").strip() or "there")


# ─── Templates: each returns (subject, html) ──────────────────────────────────

def welcome(company) -> tuple[str, str]:
    lang, n = lang_of(company), _name(company)
    if lang == "ar":
        return ("مرحباً بك في رؤية: خطوة واحدة لأول رد ذكي", _layout(
            lang, "أضف معلومات نشاطك ثم جرّب سؤال عميل حقيقي.",
            f"أهلاً {n}، بدأت تجربتك المجانية",
            ["تجربتك لمدة 14 يوماً تشمل خطة Pro كاملة: البريد وواتساب وماسنجر وإنستغرام، و200 رسالة ذكية. لن يُخصم منك أي مبلغ عند انتهائها.",
             "أسرع طريقة لترى رؤية تعمل: ارفع ملفاً عن نشاطك (الأسعار، المواعيد، السياسات)، ثم اكتب سؤالاً يرسله عملاؤك كثيراً في خانة «جرّب الذكاء الاصطناعي» في لوحة التحكم."],
            ("افتح رؤية", app_link("dashboard")),
            "عند انتهاء التجربة ينتقل حسابك تلقائياً إلى الخطة المجانية ما لم تختر خطة مدفوعة."))
    return ("Welcome to Royaa: one step to your first AI reply", _layout(
        lang, "Add your business details, then try a real customer question.",
        f"Hi {n}, your free trial has started",
        ["Your 14-day trial includes the full Pro plan: email, WhatsApp, Messenger and Instagram, and 200 AI messages. Nothing is charged when it ends.",
         "The fastest way to see Royaa work: upload a file about your business (prices, hours, policies), then type a question your customers often ask into “Try the AI” on your dashboard."],
        ("Open Royaa", app_link("dashboard")),
        "When the trial ends your account moves to the Free plan automatically unless you choose a paid plan."))


def _plan_line(lang: str) -> str:
    from app.payments.router import PLANS
    s, p = PLANS["starter"]["price"], PLANS["growth"]["price"]
    if lang == "ar":
        return f"خطة Starter بسعر {s}$ شهرياً للبريد وواتساب، وخطة Pro بسعر {p}$ شهرياً للقنوات الأربع."
    return f"Starter is ${s} a month for email and WhatsApp. Pro is ${p} a month for all four channels."


def trial_ending(company, days_left: int) -> tuple[str, str]:
    lang = lang_of(company)
    date = _fmt_date(company.trial_ends_at, lang)
    if lang == "ar":
        return (f"تنتهي تجربتك في رؤية خلال {days_left} أيام" if days_left > 1 else "تنتهي تجربتك في رؤية غداً", _layout(
            lang, "لن يُخصم أي مبلغ. إليك ما يتغير عند انتهائها.",
            f"تنتهي تجربتك في {date}",
            ["بعدها ينتقل حسابك إلى الخطة المجانية: 50 رسالة ذكية شهرياً على البريد فقط. تتوقف الردود على واتساب وماسنجر وإنستغرام حتى تختار خطة مدفوعة.",
             "إعداداتك وملفات المعرفة وسجل الرسائل تبقى كما هي.", _plan_line(lang)],
            ("قارن الخطط", app_link("billing"))))
    return (f"Your Royaa trial ends in {days_left} days" if days_left > 1 else "Your Royaa trial ends tomorrow", _layout(
        lang, "Nothing is charged. Here's what changes when it ends.",
        f"Your trial ends on {date}",
        ["After that your account moves to the Free plan: 50 AI messages a month, email only. Replies on WhatsApp, Messenger and Instagram stop until you choose a paid plan.",
         "Your settings, knowledge files and message history stay as they are.", _plan_line(lang)],
        ("Compare plans", app_link("billing"))))


def trial_ended(company) -> tuple[str, str]:
    lang = lang_of(company)
    if lang == "ar":
        return ("انتهت تجربتك وأصبحت على الخطة المجانية", _layout(
            lang, "لم يُخصم أي مبلغ. حسابك ما زال يعمل.",
            "أنت الآن على الخطة المجانية",
            ["حسابك يعمل بـ 50 رسالة ذكية شهرياً على البريد فقط، ولم يُخصم أي مبلغ.",
             "لإعادة تشغيل الردود على واتساب وماسنجر وإنستغرام اختر خطة مدفوعة. " + _plan_line(lang)],
            ("اختر خطة", app_link("billing"))))
    return ("Your trial has ended. You're on the Free plan", _layout(
        lang, "Nothing was charged. Your account still works.",
        "You're now on the Free plan",
        ["Your account keeps working with 50 AI messages a month on email only. Nothing was charged.",
         "To turn WhatsApp, Messenger and Instagram replies back on, choose a paid plan. " + _plan_line(lang)],
        ("Choose a plan", app_link("billing"))))


def plan_canceled(company, plan_name: str, can_resume: bool) -> tuple[str, str]:
    lang = lang_of(company)
    date = _fmt_date(company.current_period_end, lang)
    if lang == "ar":
        tail = (f"غيّرت رأيك؟ يمكنك استئناف الاشتراك من صفحة الفوترة قبل {date}." if can_resume
                else "يمكنك الاشتراك من جديد من صفحة الفوترة في أي وقت.")
        return (f"تم إلغاء تجديد خطة {plan_name}", _layout(
            lang, f"تبقى خطتك فعّالة حتى {date}.",
            "تم إلغاء التجديد",
            [f"لن يتم تجديد اشتراكك. تبقى خطة {plan_name} فعّالة حتى {date}، وبعدها ينتقل حسابك إلى الخطة المجانية.", tail],
            ("افتح الفوترة", app_link("billing"))))
    tail = (f"Changed your mind? You can resume from Billing any time before {date}." if can_resume
            else "You can subscribe again from Billing at any time.")
    return (f"Your {plan_name} plan won't renew", _layout(
        lang, f"You keep your plan until {date}.",
        "Your renewal is canceled",
        [f"Your subscription won't renew. You keep {plan_name} until {date}; after that the account moves to the Free plan.", tail],
        ("Open Billing", app_link("billing"))))


def plan_ended(company, plan_name: str) -> tuple[str, str]:
    lang = lang_of(company)
    if lang == "ar":
        return (f"انتهت خطة {plan_name}", _layout(
            lang, "حسابك الآن على الخطة المجانية.",
            "أنت الآن على الخطة المجانية",
            [f"انتهت فترة خطة {plan_name}. حسابك يعمل الآن بـ 50 رسالة ذكية شهرياً على البريد فقط، وكل بياناتك محفوظة."],
            ("اختر خطة", app_link("billing"))))
    return (f"Your {plan_name} plan has ended", _layout(
        lang, "Your account is now on the Free plan.",
        "You're now on the Free plan",
        [f"Your {plan_name} period has ended. Your account now runs on 50 AI messages a month, email only, and all your data is kept."],
        ("Choose a plan", app_link("billing"))))


def usage_warning(company, used: int, limit: int) -> tuple[str, str]:
    lang = lang_of(company)
    pct = round(used / limit * 100) if limit else 0
    if lang == "ar":
        return (f"استخدمت {pct}% من رسائل هذا الشهر", _layout(
            lang, f"{used} من {limit} رسالة ذكية.",
            f"استخدمت {used} من {limit} رسالة ذكية",
            ["عند الوصول إلى الحد تتوقف رؤية عن كتابة الردود حتى يتجدد الرصيد في أول الشهر، أو حتى تنتقل إلى خطة أكبر."],
            ("ترقية الخطة", app_link("billing"))))
    return (f"You've used {pct}% of this month's AI messages", _layout(
        lang, f"{used} of {limit} AI messages used.",
        f"{used} of {limit} AI messages used",
        ["When you reach the limit, Royaa stops writing replies until your count resets on the 1st of the month, or until you move to a bigger plan."],
        ("Upgrade plan", app_link("billing"))))


def payment_failed(company, plan_name: str) -> tuple[str, str]:
    lang = lang_of(company)
    if lang == "ar":
        return ("لم تنجح عملية الدفع", _layout(
            lang, "حدّث بطاقتك حتى لا تتوقف خطتك.",
            "تعذّر خصم قيمة اشتراكك",
            [f"لم نتمكن من خصم قيمة خطة {plan_name} من بطاقتك. حدّث وسيلة الدفع حتى تنجح المحاولة التالية ولا تتوقف خطتك."],
            ("تحديث وسيلة الدفع", app_link("billing"))))
    return ("Your Royaa payment didn't go through", _layout(
        lang, "Update your card so your plan doesn't stop.",
        "We couldn't charge your card",
        [f"The payment for your {plan_name} plan failed. Please update your payment method so the next attempt succeeds and your plan keeps running."],
        ("Update payment method", app_link("billing"))))


def inbox_error(company, reason: str) -> tuple[str, str]:
    lang = lang_of(company)
    who = escape(company.imap_user or "")
    why = escape(reason)
    if lang == "ar":
        return ("رؤية لا تستطيع الوصول إلى بريدك", _layout(
            lang, "لن تصل ردود على الرسائل الجديدة حتى تعيد الربط.",
            "انقطع الاتصال ببريدك",
            [f"تعذّر على رؤية تسجيل الدخول إلى <b>{who}</b>: {why}",
             "لن تحصل الرسائل الجديدة على ردود حتى تعيد ربط البريد من الإعدادات."],
            ("إعادة ربط البريد", app_link("settings"))))
    return ("Royaa can't reach your inbox", _layout(
        lang, "New emails won't get replies until you reconnect.",
        "Your inbox connection stopped working",
        [f"Royaa couldn't sign in to <b>{who}</b>: {why}",
         "New emails won't get replies until you reconnect the inbox in Settings."],
        ("Reconnect email", app_link("settings"))))


# ─── One call: in-app notification + email, once per key ─────────────────────

def notify(db, company, key: str | None, template: tuple[str, str], note: str, kind: str = "info",
           email: bool = True, background: bool = False) -> bool:
    """Record a Notification and email the account owner. With a key, does nothing the second time."""
    from app.models import Notification
    if key and was_sent(company, key):
        return False
    subject, html = template
    db.add(Notification(company_id=company.id, type=kind, message=note))
    if key:
        mark_sent(company, key)
    db.commit()
    if email and company.email:
        (send_async if background else send_system_email)(company.email, subject, html)
    return True
