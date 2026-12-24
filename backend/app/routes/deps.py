"""Shared FastAPI authentication dependencies."""

from __future__ import annotations

from typing import Any

from fastapi import Header, HTTPException

from app.db import db_session
from app.security import extract_bearer_token, resolve_user_by_token


def get_current_user(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    token = extract_bearer_token(authorization)
    if not token:
        raise HTTPException(status_code=401, detail="Missing Authorization: Bearer <token> header.")
    with db_session() as conn:
        user = resolve_user_by_token(conn, token)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid or expired bearer token.")
    return user
