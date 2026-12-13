"""The WhatsApp webhook must verify only with the configured secret token."""
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.config import settings
from app.whatsapp.router import router

app = FastAPI()
app.include_router(router)
client = TestClient(app)

URL = "/api/whatsapp/webhook"


def _verify(token):
    params = {"hub.mode": "subscribe", "hub.challenge": "12345"}
    if token is not None:
        params["hub.verify_token"] = token
    return client.get(URL, params=params)


def test_correct_token_echoes_challenge(monkeypatch):
    monkeypatch.setattr(settings, "WHATSAPP_VERIFY_TOKEN", "s3cret-value")
    res = _verify("s3cret-value")
    assert res.status_code == 200 and res.text == "12345"


@pytest.mark.parametrize("bad", ["wrong", "", None])
def test_wrong_or_missing_token_is_rejected(monkeypatch, bad):
    monkeypatch.setattr(settings, "WHATSAPP_VERIFY_TOKEN", "s3cret-value")
    assert _verify(bad).status_code == 403


def test_unset_server_token_never_verifies(monkeypatch):
    monkeypatch.setattr(settings, "WHATSAPP_VERIFY_TOKEN", "")
    assert _verify("").status_code == 403


@pytest.mark.parametrize("path", ["/webhook/diagnose", "/webhook/simulate"])
def test_debug_endpoints_are_gone(path):
    assert client.get("/api/whatsapp" + path).status_code in (404, 405)
    assert client.post("/api/whatsapp" + path).status_code in (404, 405)
