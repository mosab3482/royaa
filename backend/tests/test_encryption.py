import pytest
from cryptography.fernet import InvalidToken

from app.utils.encryption import decrypt, encrypt


def test_roundtrip_restores_plaintext():
    secret = "app-password-with-ünïcode-✓"
    assert decrypt(encrypt(secret)) == secret


def test_ciphertext_does_not_contain_plaintext():
    assert "hunter2" not in encrypt("hunter2")


def test_each_encryption_is_unique():
    assert encrypt("same") != encrypt("same")


def test_tampered_ciphertext_is_rejected():
    token = encrypt("value")
    with pytest.raises(InvalidToken):
        decrypt(token[:-4] + "AAAA")


def test_roundtrip_works_without_a_configured_key(monkeypatch):
    # Development without ENCRYPTION_KEY: one key per process, so values still decrypt
    import app.utils.encryption as enc
    monkeypatch.setattr(enc.settings, "ENCRYPTION_KEY", "")
    assert enc.decrypt(enc.encrypt("dev-only")) == "dev-only"
