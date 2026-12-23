import os
import sys
from pathlib import Path

from cryptography.fernet import Fernet

# Make `app` importable when pytest runs from the backend/ directory.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

# Settings are read at import time; give the tests a throw-away encryption key.
os.environ.setdefault("ENCRYPTION_KEY", Fernet.generate_key().decode())

# Tests may use placeholder secrets; production refuses them (see app/config.py).
os.environ.setdefault("ENVIRONMENT", "test")
