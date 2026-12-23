"""
Checks the configuration before the server starts, so the container exits with a clear
message instead of running workers that fail one by one.

    python -m app.preflight && uvicorn app.main:app ...
"""
import sys

from app.config import enforce_secure_settings, settings


def main() -> int:
    try:
        enforce_secure_settings(settings)
    except RuntimeError as error:
        print(f"Royaa preflight failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
