import base64
import os
from cryptography.fernet import Fernet
from app.config import settings


def get_fernet() -> Fernet:
    """Return a Fernet instance using the configured ENCRYPTION_KEY."""
    key = settings.ENCRYPTION_KEY
    if not key:
        # Generate a key and warn (this shouldn't happen in production)
        key = Fernet.generate_key().decode()
    # Key must be 32 url-safe base64-encoded bytes
    if isinstance(key, str):
        key = key.encode()
    return Fernet(key)


def encrypt(plaintext: str) -> str:
    """Encrypt a string and return base64-encoded ciphertext."""
    f = get_fernet()
    return f.encrypt(plaintext.encode()).decode()


def decrypt(ciphertext: str) -> str:
    """Decrypt a base64-encoded ciphertext and return plaintext."""
    f = get_fernet()
    return f.decrypt(ciphertext.encode()).decode()


def generate_key() -> str:
    """Generate a new Fernet key (call once to get ENCRYPTION_KEY value)."""
    return Fernet.generate_key().decode()
