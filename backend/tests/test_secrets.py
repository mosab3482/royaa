"""Production must not run on placeholder secrets; development and tests only warn."""
import logging
import secrets

import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.config as config
from app.config import Settings, enforce_secure_settings, is_weak_secret, secret_problems
from app.database import get_db
from app.main import app
from app.models import Admin, Base

STRONG = secrets.token_urlsafe(48)
STRONG_ADMIN = secrets.token_urlsafe(48)
BUILT_IN_DEFAULT = "changeme-company-secret-key-min-32-chars"
ENV_EXAMPLE_ADMIN = "change_me_to_a_long_random_string_for_admin_32_chars"


def make(**overrides) -> Settings:
    values = {
        "SECRET_KEY": STRONG,
        "ADMIN_SECRET_KEY": STRONG_ADMIN,
        "ENCRYPTION_KEY": Fernet.generate_key().decode(),
        "ENVIRONMENT": "production",
    }
    values.update(overrides)
    return Settings(_env_file=None, **values)


# ── Which values count as weak ──────────────────────────────────────────────────

@pytest.mark.parametrize("value", [
    BUILT_IN_DEFAULT,
    "change_me_to_a_long_random_string_for_companies_32_chars",   # .env.example
    "CHANGE-ME-this-one-is-long-enough-to-pass-the-length-rule",
    "short-but-random-Xk29",                                       # under 32 characters
    "",
])
def test_placeholder_or_short_secrets_are_weak(value):
    assert is_weak_secret(value)


def test_random_secret_is_strong():
    assert not is_weak_secret(STRONG)


def test_good_settings_have_no_problems():
    assert secret_problems(make()) == []


def test_each_weak_value_is_reported_by_name():
    problems = " ".join(secret_problems(make(SECRET_KEY=BUILT_IN_DEFAULT,
                                             ENCRYPTION_KEY="your_base64_fernet_key_here")))
    assert "SECRET_KEY" in problems and "ENCRYPTION_KEY" in problems
    assert "ADMIN_SECRET_KEY" not in problems


def test_empty_encryption_key_is_a_problem():
    assert any("ENCRYPTION_KEY" in p for p in secret_problems(make(ENCRYPTION_KEY="")))


# ── What happens at startup ─────────────────────────────────────────────────────

def test_production_is_the_default_environment():
    assert Settings.model_fields["ENVIRONMENT"].default == "production"


def test_production_refuses_weak_secrets():
    with pytest.raises(RuntimeError, match="ADMIN_SECRET_KEY"):
        enforce_secure_settings(make(ADMIN_SECRET_KEY=ENV_EXAMPLE_ADMIN))


def test_strong_production_settings_pass():
    enforce_secure_settings(make())


@pytest.mark.parametrize("environment", ["development", "test"])
def test_development_only_warns(environment, caplog):
    with caplog.at_level(logging.WARNING):
        enforce_secure_settings(make(ENVIRONMENT=environment, SECRET_KEY=BUILT_IN_DEFAULT))
    assert "SECRET_KEY" in caplog.text


# ── The first admin can't be created with a publicly known secret ───────────────

@pytest.fixture
def client():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine)

    def override_db():
        db = session()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_db
    yield TestClient(app), session
    app.dependency_overrides.pop(get_db, None)


def _create_admin(http, secret):
    return http.post("/api/admin/create-first-admin",
                     json={"email": "owner@example.com", "password": "a-long-password-123", "secret": secret})


def test_admin_creation_refused_while_admin_secret_is_weak(client, monkeypatch):
    http, session = client
    monkeypatch.setattr(config.settings, "ADMIN_SECRET_KEY", ENV_EXAMPLE_ADMIN)
    assert _create_admin(http, ENV_EXAMPLE_ADMIN).status_code == 403
    assert session().query(Admin).count() == 0


def test_admin_creation_needs_the_exact_strong_secret(client, monkeypatch):
    http, session = client
    monkeypatch.setattr(config.settings, "ADMIN_SECRET_KEY", STRONG_ADMIN)
    assert _create_admin(http, STRONG_ADMIN[:-1] + "x").status_code == 403
    assert _create_admin(http, STRONG_ADMIN).status_code == 201
    assert session().query(Admin).count() == 1
