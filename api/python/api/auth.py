import datetime
import hashlib
import secrets

import jwt
from fastapi import HTTPException, status
from jwt.exceptions import PyJWTError
from pydantic import BaseModel
from sqlmodel import Session, select

from api.config import JWT_SECRET_KEY
from api.model import ApiToken


class TokenData(BaseModel):
    user_id: str | None = None
    email: str | None = None


class Token(BaseModel):
    access_token: str
    token_type: str
    expires_in: int


JWT_ALGORITHM = "HS256"
JWT_ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 * 7


def verify_token(token: str) -> TokenData:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )

    try:
        payload = jwt.decode(token, JWT_SECRET_KEY, algorithms=[JWT_ALGORITHM])
        user_id: str | None = payload.get("sub")
        email: str | None = payload.get("email")

        if user_id is None:
            raise credentials_exception

        return TokenData(user_id=user_id, email=email)
    except PyJWTError:
        raise credentials_exception from None


def create_token_response(user_id: str, email: str) -> Token:
    expire = datetime.datetime.now(datetime.UTC) + datetime.timedelta(
        minutes=JWT_ACCESS_TOKEN_EXPIRE_MINUTES
    )

    encoded_jwt = jwt.encode(
        {"sub": user_id, "email": email, "exp": expire},
        JWT_SECRET_KEY,
        algorithm=JWT_ALGORITHM,
    )

    return Token(
        access_token=encoded_jwt,
        token_type="bearer",
        expires_in=JWT_ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )


API_TOKEN_PREFIX = "stride_"
API_TOKEN_TOUCH_INTERVAL = datetime.timedelta(hours=1)


def generate_api_token() -> str:
    return API_TOKEN_PREFIX + secrets.token_urlsafe(32)


def hash_api_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def verify_api_token(session: Session, token: str) -> str | None:
    api_token = session.exec(
        select(ApiToken).where(ApiToken.token_hash == hash_api_token(token))
    ).first()
    if api_token is None:
        return None

    now = datetime.datetime.now(datetime.UTC)
    last_used = api_token.last_used_at
    if last_used is not None and last_used.tzinfo is None:
        last_used = last_used.replace(tzinfo=datetime.UTC)
    if last_used is None or now - last_used > API_TOKEN_TOUCH_INTERVAL:
        api_token.last_used_at = now
        session.add(api_token)
        session.commit()

    return api_token.user_id
