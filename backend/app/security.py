"""Password hashing and per-user Bearer token authentication."""

from __future__ import annotations

import hashlib
import hmac
import secrets
import sqlite3
from contextvars import ContextVar
from datetime import datetime, timedelta, timezone
from typing import Any

from app.db import parse_json_list

# Request-scoped authenticated user ID for MCP tool calls
current_mcp_user_id: ContextVar[str | None] = ContextVar("current_mcp_user_id", default=None)


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def hash_password(password: str, salt: str | None = None) -> str:
    if salt is None:
        salt = secrets.token_hex(16)
    dk = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt.encode("utf-8"),
        n=2**14,
        r=8,
        p=1,
        dklen=32,
    )
    return f"scrypt${salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algo, salt, hex_digest = stored_hash.split("$", 2)
        if algo != "scrypt":
            return False
        candidate = hash_password(password, salt=salt).split("$", 2)[2]
        return hmac.compare_digest(candidate, hex_digest)
    except Exception:
        return False


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def issue_token(
    conn: sqlite3.Connection,
    user_id: str,
    label: str = "session",
    ttl_days: int = 30,
) -> str:
    raw_token = f"twg_{secrets.token_urlsafe(32)}"
    token_hash = hash_token(raw_token)
    now = datetime.now(timezone.utc)
    expires_at = (now + timedelta(days=ttl_days)).isoformat() if ttl_days > 0 else None
    conn.execute(
        """
        INSERT INTO auth_tokens (token_hash, user_id, label, created_at, expires_at)
        VALUES (?, ?, ?, ?, ?)
        """,
        (token_hash, user_id, label, now.isoformat(), expires_at),
    )
    return raw_token


def resolve_user_by_token(conn: sqlite3.Connection, token: str | None) -> dict[str, Any] | None:
    if not token:
        return None
    tok = token.strip()
    if tok.lower().startswith("bearer "):
        tok = tok[7:].strip()
    if not tok:
        return None

    t_hash = hash_token(tok)
    row = conn.execute(
        """
        SELECT u.*, t.expires_at AS token_expires_at
        FROM auth_tokens t
        JOIN users u ON u.id = t.user_id
        WHERE t.token_hash = ?
        """,
        (t_hash,),
    ).fetchone()
    if not row:
        return None

    exp = row["token_expires_at"]
    if exp:
        try:
            if datetime.fromisoformat(exp) < datetime.now(timezone.utc):
                return None
        except ValueError:
            return None

    return row_to_user(row)


def row_to_user(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "email": row["email"],
        "name": row["name"],
        "address": row["address"],
        "city": row["city"],
        "lat": float(row["lat"]),
        "lng": float(row["lng"]),
        "diet": row["diet"],
        "allergens": parse_json_list(row["allergens_json"]),
        "default_budget": int(row["default_budget"]),
        "is_eval": bool(row["is_eval"]),
        "created_at": row["created_at"],
    }


def extract_bearer_token(auth_header: str | None) -> str | None:
    if not auth_header:
        return None
    parts = auth_header.strip().split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer" and parts[1].strip():
        return parts[1].strip()
    return None
