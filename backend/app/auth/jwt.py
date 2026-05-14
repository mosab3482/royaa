from datetime import datetime, timedelta
from typing import Optional
from jose import JWTError, jwt
from app.config import settings
import bcrypt

def hash_password(password: str) -> str:
    # Hash a password for the first time
    # bcrypt.hashpw returns bytes, we decode it to string to store in DB
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(password.encode('utf-8'), salt).decode('utf-8')

def verify_password(plain: str, hashed: str) -> bool:
    # Check hashed password. Using bcrypt, the salt is saved into the hash itself
    return bcrypt.checkpw(plain.encode('utf-8'), hashed.encode('utf-8'))


def create_company_token(company_id: str) -> str:
    expire = datetime.utcnow() + timedelta(days=settings.JWT_EXPIRE_DAYS)
    data = {"sub": company_id, "type": "company", "exp": expire}
    return jwt.encode(data, settings.SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def create_admin_token(admin_id: str) -> str:
    expire = datetime.utcnow() + timedelta(days=settings.JWT_EXPIRE_DAYS)
    data = {"sub": admin_id, "type": "admin", "exp": expire}
    return jwt.encode(data, settings.ADMIN_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_company_token(token: str) -> Optional[str]:
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
        if payload.get("type") != "company":
            return None
        return payload.get("sub")
    except JWTError:
        return None


def decode_admin_token(token: str) -> Optional[str]:
    try:
        payload = jwt.decode(token, settings.ADMIN_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
        if payload.get("type") != "admin":
            return None
        return payload.get("sub")
    except JWTError:
        return None
