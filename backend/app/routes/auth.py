"""Auth, profile, and automated-eval token endpoints.

Required contract:
    POST /api/eval/token
    Body: {"diet": "veg"|"jain"|"eggetarian"|"nonveg", "allergens": [...], "city": "...", "budget": 500}
    Returns: {"token": "...", "user_id": "...", "profile": {...}}
"""

from __future__ import annotations

import json
import secrets
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException

from app.db import db_session
from app.eta import city_center, normalize_city
from app.guardrails import normalize_allergens, normalize_diet
from app.models import (
    EvalTokenRequest,
    EvalTokenResponse,
    LoginRequest,
    ProfileUpdateRequest,
    SignupRequest,
)
from app.routes.deps import get_current_user
from app.security import extract_bearer_token, hash_password, hash_token, issue_token, utc_now_iso, verify_password
from app.services.commerce import create_eval_user_and_token, get_user_by_id

router = APIRouter(prefix="/api", tags=["auth"])


@router.post("/auth/signup")
def signup(payload: SignupRequest) -> dict[str, Any]:
    email = payload.email.strip().lower()
    if "@" not in email:
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")

    norm_diet = normalize_diet(payload.diet)
    norm_allergens = normalize_allergens(payload.allergens)
    norm_city = normalize_city(payload.city)
    lat, lng, default_addr = city_center(norm_city)
    uid = f"usr_{secrets.token_hex(6)}"

    with db_session() as conn:
        exists = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
        if exists:
            raise HTTPException(status_code=409, detail="An account with this email already exists.")
        conn.execute(
            """
            INSERT INTO users
                (id, email, name, password_hash, address, city, lat, lng,
                 diet, allergens_json, default_budget, is_eval, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
            """,
            (
                uid,
                email,
                payload.name.strip(),
                hash_password(payload.password),
                (payload.address or default_addr).strip(),
                norm_city,
                lat,
                lng,
                norm_diet,
                json.dumps(norm_allergens),
                int(payload.default_budget),
                utc_now_iso(),
            ),
        )
        token = issue_token(conn, uid, label="web")
        user = get_user_by_id(conn, uid)
    return {"token": token, "user": user}


@router.post("/auth/login")
def login(payload: LoginRequest) -> dict[str, Any]:
    email = payload.email.strip().lower()
    with db_session() as conn:
        row = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
        if not row or not verify_password(payload.password, row["password_hash"]):
            raise HTTPException(status_code=401, detail="Invalid email or password.")
        token = issue_token(conn, row["id"], label="web")
        user = get_user_by_id(conn, row["id"])
    return {"token": token, "user": user}


@router.post("/auth/logout")
def logout(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    token = extract_bearer_token(authorization)
    if token:
        with db_session() as conn:
            conn.execute("DELETE FROM auth_tokens WHERE token_hash = ?", (hash_token(token),))
    return {"ok": True}


@router.get("/auth/me")
def get_me(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    return {"user": user}


@router.put("/auth/me")
def update_me(payload: ProfileUpdateRequest, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    city = normalize_city(payload.city) if payload.city else user["city"]
    lat = payload.lat if payload.lat is not None else user["lat"]
    lng = payload.lng if payload.lng is not None else user["lng"]
    address = payload.address.strip() if payload.address is not None else user["address"]

    if payload.city and payload.lat is None and payload.lng is None and normalize_city(payload.city) != user["city"]:
        lat, lng, default_addr = city_center(city)
        if not payload.address:
            address = default_addr

    diet = normalize_diet(payload.diet) if payload.diet else user["diet"]
    allergens = normalize_allergens(payload.allergens) if payload.allergens is not None else user["allergens"]
    budget = int(payload.default_budget) if payload.default_budget is not None else user["default_budget"]
    name = payload.name.strip() if payload.name else user["name"]

    with db_session() as conn:
        conn.execute(
            """
            UPDATE users
            SET name = ?, address = ?, city = ?, lat = ?, lng = ?,
                diet = ?, allergens_json = ?, default_budget = ?
            WHERE id = ?
            """,
            (name, address, city, float(lat), float(lng), diet, json.dumps(allergens), budget, user["id"]),
        )
        updated = get_user_by_id(conn, user["id"])
    return {"user": updated}


@router.post("/eval/token", response_model=EvalTokenResponse)
def eval_token(payload: EvalTokenRequest) -> dict[str, Any]:
    """Create a fresh isolated user with the requested profile and return a Bearer token usable on /mcp."""
    try:
        with db_session() as conn:
            result = create_eval_user_and_token(
                conn,
                diet=payload.diet,
                allergens=payload.allergens,
                city=payload.city,
                budget=payload.budget,
                address=payload.address,
                name=payload.name,
            )
        return result
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
