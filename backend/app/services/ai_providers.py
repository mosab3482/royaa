"""
AI provider layer for Royaa.

One small interface over several LLM providers so the admin can pick the
active provider, a fallback provider, and the model for each, from the admin
console, with no redeploy.

  * groq      - free tier, OpenAI-compatible, very fast           (default)
  * gemini    - free tier via Google AI Studio, OpenAI-compatible
  * anthropic - Claude Haiku, cheap paid tier, official SDK
  * deepseek  - cheap paid tier, OpenAI-compatible

Settings live in the `system_settings` table (keys prefixed with "ai.").
API keys are stored Fernet-encrypted and never returned to the browser.
A .env key, when set, is used if no key was saved in the console.

Efficiency:
  * one pooled httpx client for every OpenAI-compatible provider;
    one cached Anthropic client per key
  * settings cached in memory for 30 s and invalidated on save
  * the caller sends the static part of the prompt (rules + knowledge base)
    as the system message, so providers that cache prompt prefixes reuse it
"""
from __future__ import annotations

import html
import json
import logging
import re
import threading
import time
from dataclasses import dataclass, field

import httpx

from app.config import settings as env

logger = logging.getLogger(__name__)


# ─── Provider catalogue ───────────────────────────────────────────────────────

PROVIDERS: dict[str, dict] = {
    "groq": {
        "label": "Groq",
        "tier": "free",
        "kind": "openai",
        "base_url": "https://api.groq.com/openai/v1",
        "default_model": "openai/gpt-oss-120b",
        "suggested_models": ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
        # Groq's free tier allows ~8k tokens per minute per model, so a large
        # knowledge base must be trimmed to the passages relevant to the email.
        "default_kb_budget": 12_000,
        "env_key": "GROQ_API_KEY",
        "key_url": "https://console.groq.com/keys",
        "note": "Free tier. Fast. Groq does not train on API data. Daily/minute caps are low, so large knowledge bases are trimmed to the most relevant passages.",
    },
    "gemini": {
        "label": "Google Gemini",
        "tier": "free",
        "kind": "openai",
        "base_url": "https://generativelanguage.googleapis.com/v1beta/openai",
        "default_model": "gemini-flash-latest",
        "suggested_models": ["gemini-flash-latest", "gemini-flash-lite-latest"],
        "default_kb_budget": 80_000,
        "env_key": "GEMINI_API_KEY",
        "key_url": "https://aistudio.google.com/app/apikey",
        "note": "Free tier with low daily request caps. On the free tier Google may use prompts to improve its products. Best used as a fallback, or with billing enabled.",
    },
    "anthropic": {
        "label": "Anthropic Claude",
        "tier": "paid",
        "kind": "anthropic",
        "default_model": "claude-haiku-5-5",
        "suggested_models": ["claude-haiku-5-5", "claude-sonnet-5-6"],
        "default_kb_budget": 80_000,
        "env_key": "ANTHROPIC_API_KEY",
        "key_url": "https://platform.claude.com/settings/keys",
        "note": "Claude Haiku 5.5: $0.10 / $0.50 per million input/output tokens. Strong Arabic and French, schema-checked JSON, prompt caching.",
    },
    "deepseek": {
        "label": "DeepSeek",
        "tier": "paid",
        "kind": "openai",
        "base_url": "https://api.deepseek.com",
        "default_model": "deepseek-flash",
        "suggested_models": ["deepseek-flash", "deepseek-v4-pro"],
        "default_kb_budget": 80_000,
        "env_key": "DEEPSEEK_API_KEY",
        "key_url": "https://platform.deepseek.com/api_keys",
        "note": "Cheap paid tier with automatic prompt caching. Servers are in China, so check your customers' data-residency requirements.",
    },
}

DEFAULT_ACTIVE = "groq"
REQUEST_TIMEOUT = httpx.Timeout(60.0, connect=10.0)


# ─── Errors ───────────────────────────────────────────────────────────────────

class AIProviderError(Exception):
    """A provider call failed. `retryable` means another provider may succeed."""

    def __init__(self, provider: str, message: str, *, status: int | None = None,
                 rate_limited: bool = False, retryable: bool = True):
        super().__init__(f"[{provider}] {message}")
        self.provider = provider
        self.status = status
        self.rate_limited = rate_limited
        self.retryable = retryable


class AIUnavailableError(Exception):
    """Every configured provider failed."""

    def __init__(self, errors: list[AIProviderError]):
        self.errors = errors
        self.rate_limited = any(e.rate_limited for e in errors)
        super().__init__("; ".join(str(e) for e in errors) or "No AI provider is configured")


# ─── Settings (DB-backed, cached) ─────────────────────────────────────────────

@dataclass
class ProviderConfig:
    name: str
    model: str
    api_key: str
    kb_budget: int

    @property
    def spec(self) -> dict:
        return PROVIDERS[self.name]


@dataclass
class AISettings:
    active: str
    fallback: str  # "" = no fallback
    providers: dict[str, ProviderConfig] = field(default_factory=dict)

    def chain(self) -> list[ProviderConfig]:
        """Active provider, then fallback, skipping any without a key."""
        names = [self.active] + ([self.fallback] if self.fallback and self.fallback != self.active else [])
        return [self.providers[n] for n in names if n in self.providers and self.providers[n].api_key]


_cache_lock = threading.Lock()
_cache: tuple[float, AISettings] | None = None
_CACHE_TTL = 30.0


def _read_settings_from_db() -> AISettings:
    from app.database import SessionLocal
    from app.models import SystemSetting
    from app.utils.encryption import decrypt

    db = SessionLocal()
    try:
        rows = {r.key: r.value for r in db.query(SystemSetting).filter(SystemSetting.key.like("ai.%")).all()}
    finally:
        db.close()

    providers: dict[str, ProviderConfig] = {}
    for name, spec in PROVIDERS.items():
        key = ""
        enc = rows.get(f"ai.{name}.api_key") or ""
        if enc:
            try:
                key = decrypt(enc)
            except Exception:
                logger.error(f"AI settings: cannot decrypt the saved {name} key (ENCRYPTION_KEY changed?)")
        if not key:
            key = getattr(env, spec["env_key"], "") or ""
        try:
            budget = int(rows.get(f"ai.{name}.kb_budget") or spec["default_kb_budget"])
        except ValueError:
            budget = spec["default_kb_budget"]
        providers[name] = ProviderConfig(
            name=name,
            model=(rows.get(f"ai.{name}.model") or spec["default_model"]).strip(),
            api_key=key.strip(),
            kb_budget=max(2_000, budget),
        )

    active = rows.get("ai.active_provider") or DEFAULT_ACTIVE
    if active not in PROVIDERS:
        active = DEFAULT_ACTIVE
    fallback = rows.get("ai.fallback_provider") or ""
    if fallback not in PROVIDERS:
        fallback = ""
    return AISettings(active=active, fallback=fallback, providers=providers)


def get_ai_settings(fresh: bool = False) -> AISettings:
    global _cache
    with _cache_lock:
        if not fresh and _cache and time.monotonic() - _cache[0] < _CACHE_TTL:
            return _cache[1]
    s = _read_settings_from_db()
    with _cache_lock:
        _cache = (time.monotonic(), s)
    return s


def invalidate_settings_cache() -> None:
    global _cache
    with _cache_lock:
        _cache = None


# ─── Usage stats (in memory, since process start) ─────────────────────────────

_stats_lock = threading.Lock()
_stats: dict[str, dict] = {}


def _record(provider: str, ok: bool, latency_ms: float, usage: dict | None = None, error: str = "") -> None:
    with _stats_lock:
        s = _stats.setdefault(provider, {
            "calls": 0, "failures": 0, "total_latency_ms": 0.0,
            "input_tokens": 0, "output_tokens": 0, "cached_tokens": 0,
            "last_error": "", "last_error_at": None,
        })
        s["calls"] += 1
        if ok:
            s["total_latency_ms"] += latency_ms
            if usage:
                s["input_tokens"] += usage.get("input", 0)
                s["output_tokens"] += usage.get("output", 0)
                s["cached_tokens"] += usage.get("cached", 0)
        else:
            s["failures"] += 1
            s["last_error"] = error[:300]
            s["last_error_at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def get_usage_stats() -> dict:
    with _stats_lock:
        out = {}
        for name, s in _stats.items():
            ok_calls = s["calls"] - s["failures"]
            out[name] = {
                **{k: v for k, v in s.items() if k != "total_latency_ms"},
                "avg_latency_ms": round(s["total_latency_ms"] / ok_calls) if ok_calls else None,
            }
        return out


# ─── Admin alert on repeated failures ────────────────────────────────────────
# When the active provider fails ALERT_AFTER times in a row, the admins get an
# email (system SMTP) and a banner in Admin → AI providers. At most one email
# per ALERT_COOLDOWN. The banner clears itself on the next successful call.

ALERT_AFTER = 3
ALERT_COOLDOWN = 3600.0  # seconds
ALERT_KEY = "ai.alert"

_streak_lock = threading.Lock()
_streaks: dict[str, int] = {}
_last_alert_at = 0.0
_alert_open: bool | None = None  # None: unknown since restart (a saved alert may exist)


def _save_setting(key: str, value: str) -> None:
    from app.database import SessionLocal
    from app.models import SystemSetting

    db = SessionLocal()
    try:
        row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
        if row:
            row.value = value
        else:
            db.add(SystemSetting(key=key, value=value))
        db.commit()
    finally:
        db.close()


def get_alert() -> dict | None:
    from app.database import SessionLocal
    from app.models import SystemSetting

    db = SessionLocal()
    try:
        row = db.query(SystemSetting).filter(SystemSetting.key == ALERT_KEY).first()
    finally:
        db.close()
    try:
        return json.loads(row.value) if row and row.value else None
    except ValueError:
        return None


def clear_alert() -> None:
    global _alert_open
    with _streak_lock:
        _alert_open = False
    _save_setting(ALERT_KEY, "")


def _send_alert(alert: dict) -> None:
    try:
        _save_setting(ALERT_KEY, json.dumps(alert))
        from app.auth.router import send_email_background
        from app.database import SessionLocal
        from app.models import Admin

        db = SessionLocal()
        try:
            emails = [a.email for a in db.query(Admin).all()]
        finally:
            db.close()
        body = (
            f"<p>The active AI provider <b>{alert['label']}</b> ({alert['model']}) has failed "
            f"{alert['failures']} times in a row.</p>"
            f"<p>Last error: <code>{html.escape(alert['last_error'])}</code></p>"
            f"<p>New messages are going to the fallback provider, or waiting for manual review "
            f"if none is set. Check the key and quota in Admin → AI providers.</p>"
        )
        for to in emails:
            send_email_background(to, f"Royaa: {alert['label']} is failing", body)
        logger.error(f"AI alert raised: {alert['label']} failed {alert['failures']} times in a row")
    except Exception as e:
        logger.error(f"Could not raise the AI alert: {e}")


def _track_outcome(cfg: ProviderConfig, ok: bool, error: str = "") -> None:
    global _last_alert_at, _alert_open
    active = get_ai_settings().active
    raise_alert = resolve = False
    with _streak_lock:
        if ok:
            _streaks[cfg.name] = 0
            resolve = _alert_open is not False and cfg.name == active
            if resolve:
                _alert_open = False
        else:
            n = _streaks.get(cfg.name, 0) + 1
            _streaks[cfg.name] = n
            now = time.monotonic()
            if cfg.name == active and n >= ALERT_AFTER and (not _alert_open or now - _last_alert_at >= ALERT_COOLDOWN):
                raise_alert, _alert_open, _last_alert_at = True, True, now
                failures = n
    if raise_alert:
        alert = {
            "provider": cfg.name,
            "label": cfg.spec["label"],
            "model": cfg.model,
            "failures": failures,
            "last_error": error[:300],
            "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        }
        threading.Thread(target=_send_alert, args=(alert,), daemon=True).start()
    elif resolve:
        threading.Thread(target=clear_alert, daemon=True).start()


# ─── Transport: OpenAI-compatible (httpx) ─────────────────────────────────────

_http: httpx.Client | None = None
_http_lock = threading.Lock()


def _http_client() -> httpx.Client:
    global _http
    if _http is None:
        with _http_lock:
            if _http is None:
                _http = httpx.Client(
                    timeout=REQUEST_TIMEOUT,
                    limits=httpx.Limits(max_connections=20, max_keepalive_connections=10),
                )
    return _http


def _openai_error(provider: str, resp: httpx.Response) -> AIProviderError:
    try:
        body = resp.json()
        msg = (body.get("error") or {}).get("message") if isinstance(body.get("error"), dict) else body.get("error") or body
    except Exception:
        msg = resp.text[:300]
    status = resp.status_code
    return AIProviderError(
        provider, f"HTTP {status}: {msg}", status=status,
        rate_limited=status == 429,
        # A bad request with this prompt (e.g. too large) may still work elsewhere.
        retryable=True,
    )


def _openai_chat(cfg: ProviderConfig, system: str, user: str, *, max_tokens: int, json_mode: bool) -> tuple[str, dict]:
    payload: dict = {
        "model": cfg.model,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        "max_tokens": max_tokens,
        "temperature": 0.3,
    }
    if json_mode:
        payload["response_format"] = {"type": "json_object"}
    if cfg.name == "groq" and cfg.model.startswith("openai/gpt-oss"):
        payload["reasoning_effort"] = "low"  # replies, not maths: keep it fast and cheap

    try:
        resp = _http_client().post(
            f"{cfg.spec['base_url']}/chat/completions",
            headers={"Authorization": f"Bearer {cfg.api_key}"},
            json=payload,
        )
    except httpx.TimeoutException:
        raise AIProviderError(cfg.name, "request timed out")
    except httpx.HTTPError as e:
        raise AIProviderError(cfg.name, f"network error: {e}")

    if resp.status_code >= 400:
        raise _openai_error(cfg.name, resp)

    data = resp.json()
    choice = (data.get("choices") or [{}])[0]
    text = ((choice.get("message") or {}).get("content") or "").strip()
    if not text:
        raise AIProviderError(cfg.name, f"empty response (finish_reason={choice.get('finish_reason')})")
    u = data.get("usage") or {}
    cached = (u.get("prompt_tokens_details") or {}).get("cached_tokens") or u.get("prompt_cache_hit_tokens") or 0
    return text, {"input": u.get("prompt_tokens", 0), "output": u.get("completion_tokens", 0), "cached": cached}


def _openai_list_models(cfg: ProviderConfig) -> list[str]:
    try:
        resp = _http_client().get(
            f"{cfg.spec['base_url']}/models",
            headers={"Authorization": f"Bearer {cfg.api_key}"},
            timeout=15.0,
        )
    except httpx.HTTPError as e:
        raise AIProviderError(cfg.name, f"network error: {e}")
    if resp.status_code >= 400:
        raise _openai_error(cfg.name, resp)
    ids = [m.get("id", "") for m in resp.json().get("data", [])]
    return sorted(i.removeprefix("models/") for i in ids if i)


# ─── Transport: Anthropic (official SDK) ──────────────────────────────────────

_anthropic_clients: dict[str, object] = {}
_anthropic_lock = threading.Lock()


def _anthropic_client(api_key: str):
    import anthropic

    with _anthropic_lock:
        c = _anthropic_clients.get(api_key)
        if c is None:
            # base_url is pinned so a stray ANTHROPIC_BASE_URL in the server
            # environment can never redirect customer messages elsewhere.
            c = anthropic.Anthropic(api_key=api_key, base_url="https://api.anthropic.com",
                                    timeout=60.0, max_retries=1)
            _anthropic_clients.clear()  # keep only the current key
            _anthropic_clients[api_key] = c
        return c


def _anthropic_error(provider: str, e: Exception) -> AIProviderError:
    import anthropic

    if isinstance(e, anthropic.RateLimitError):
        return AIProviderError(provider, "rate limited", status=429, rate_limited=True)
    if isinstance(e, anthropic.AuthenticationError):
        return AIProviderError(provider, "invalid API key", status=401)
    if isinstance(e, anthropic.NotFoundError):
        return AIProviderError(provider, "model not found", status=404)
    if isinstance(e, anthropic.APIStatusError):
        return AIProviderError(provider, f"HTTP {e.status_code}: {e.message}", status=e.status_code)
    if isinstance(e, anthropic.APITimeoutError):
        return AIProviderError(provider, "request timed out")
    if isinstance(e, anthropic.APIConnectionError):
        return AIProviderError(provider, "network error")
    return AIProviderError(provider, str(e))


def _anthropic_chat(cfg: ProviderConfig, system: str, user: str, *, max_tokens: int,
                    json_schema: dict | None) -> tuple[str, dict]:
    import anthropic

    kwargs: dict = {
        "model": cfg.model,
        "max_tokens": max_tokens,
        # The system prompt (rules + knowledge base) is identical for every
        # email of a company, so cache it: repeat reads cost ~10% of input.
        "system": [{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}],
        "messages": [{"role": "user", "content": user}],
        "output_config": {"effort": "low"},
    }
    if json_schema:
        kwargs["output_config"]["format"] = {"type": "json_schema", "schema": json_schema}

    try:
        resp = _anthropic_client(cfg.api_key).messages.create(**kwargs)
    except anthropic.APIError as e:
        raise _anthropic_error(cfg.name, e)

    if resp.stop_reason not in ("end_turn", "stop_sequence"):
        # refusal, max_tokens, schema_enforcement_failed, ...: unusable output
        raise AIProviderError(cfg.name, f"no usable output (stop_reason={resp.stop_reason})")
    text = next((b.text for b in reversed(resp.content) if b.type == "text"), "").strip()
    if not text:
        raise AIProviderError(cfg.name, "empty response")
    u = resp.usage
    return text, {
        "input": (u.input_tokens or 0) + (u.cache_read_input_tokens or 0) + (u.cache_creation_input_tokens or 0),
        "output": u.output_tokens or 0,
        "cached": u.cache_read_input_tokens or 0,
    }


def _anthropic_list_models(cfg: ProviderConfig) -> list[str]:
    import anthropic

    try:
        return sorted(m.id for m in _anthropic_client(cfg.api_key).models.list(limit=100))
    except anthropic.APIError as e:
        raise _anthropic_error(cfg.name, e)


# ─── Public API ───────────────────────────────────────────────────────────────

def call_provider(cfg: ProviderConfig, system: str, user: str, *, max_tokens: int = 1500,
                  json_schema: dict | None = None) -> tuple[str, dict]:
    """Call one provider. Returns (text, usage). Raises AIProviderError."""
    t0 = time.perf_counter()
    try:
        if cfg.spec["kind"] == "anthropic":
            text, usage = _anthropic_chat(cfg, system, user, max_tokens=max_tokens, json_schema=json_schema)
        else:
            text, usage = _openai_chat(cfg, system, user, max_tokens=max_tokens, json_mode=json_schema is not None)
    except AIProviderError as e:
        _record(cfg.name, False, 0, error=str(e))
        _track_outcome(cfg, False, str(e))
        raise
    latency = (time.perf_counter() - t0) * 1000
    _record(cfg.name, True, latency, usage)
    _track_outcome(cfg, True)
    logger.info(
        f"AI {cfg.name}/{cfg.model}: {latency:.0f} ms, in={usage['input']} "
        f"(cached {usage['cached']}), out={usage['output']}"
    )
    return text, usage


def complete(build_prompt, *, max_tokens: int = 1500, json_schema: dict | None = None) -> tuple[str, ProviderConfig]:
    """
    Run the request on the active provider, failing over to the fallback.

    `build_prompt(cfg)` returns (system, user) for a provider, so the caller
    can size the knowledge base to that provider's budget.
    Returns (text, provider_config). Raises AIUnavailableError.
    """
    errors: list[AIProviderError] = []
    for cfg in get_ai_settings().chain():
        system, user = build_prompt(cfg)
        try:
            text, _ = call_provider(cfg, system, user, max_tokens=max_tokens, json_schema=json_schema)
            return text, cfg
        except AIProviderError as e:
            logger.warning(f"AI provider failed: {e}")
            errors.append(e)
            if not e.retryable:
                break
    raise AIUnavailableError(errors)


def list_models(cfg: ProviderConfig) -> list[str]:
    if cfg.spec["kind"] == "anthropic":
        return _anthropic_list_models(cfg)
    return _openai_list_models(cfg)


def parse_json_object(text: str) -> dict:
    """Parse a JSON object, tolerating code fences or text around it."""
    try:
        data = json.loads(text)
        if isinstance(data, dict):
            return data
    except json.JSONDecodeError:
        pass
    m = re.search(r"\{.*\}", text, re.DOTALL)
    if m:
        data = json.loads(m.group())
        if isinstance(data, dict):
            return data
    raise ValueError("response is not a JSON object")
