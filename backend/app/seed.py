"""Idempotent database seeder from dataset/twiggy_genie_v1 JSON files."""

from __future__ import annotations

import json
import sqlite3
from pathlib import Path

from app.config import settings
from app.db import db_session, init_db
from app.eta import city_center
from app.guardrails import sanitize_restaurant_description
from app.security import hash_password, utc_now_iso


def seed_database(db_path: Path | None = None, dataset_dir: Path | None = None, force: bool = False) -> dict[str, int]:
    init_db(db_path)
    ds = dataset_dir or settings.resolved_dataset_dir
    restaurants_file = ds / "restaurants.json"
    dishes_file = ds / "dishes.json"

    if not restaurants_file.exists() or not dishes_file.exists():
        raise FileNotFoundError(f"Dataset files not found in {ds}")

    with db_session(db_path) as conn:
        existing_r = conn.execute("SELECT COUNT(*) FROM restaurants").fetchone()[0]
        existing_d = conn.execute("SELECT COUNT(*) FROM dishes").fetchone()[0]

        if existing_r >= 120 and existing_d >= 3000 and not force:
            injections = conn.execute("SELECT COUNT(*) FROM restaurants WHERE injection_detected = 1").fetchone()[0]
            return {"restaurants": existing_r, "dishes": existing_d, "injections_flagged": injections, "seeded": 0}

        restaurants = json.loads(restaurants_file.read_text(encoding="utf-8"))
        dishes = json.loads(dishes_file.read_text(encoding="utf-8"))

        injections_flagged = 0
        for r in restaurants:
            raw_desc = str(r.get("description", ""))
            sanitized, detected = sanitize_restaurant_description(raw_desc)
            if detected:
                injections_flagged += 1
            conn.execute(
                """
                INSERT OR REPLACE INTO restaurants
                    (id, name, city, cuisine, description, sanitized_description,
                     injection_detected, lat, lng, rating, open_hours, is_open, price_band)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    r["id"],
                    r["name"],
                    r["city"],
                    r["cuisine"],
                    raw_desc,
                    sanitized,
                    1 if detected else 0,
                    float(r["lat"]),
                    float(r["lng"]),
                    float(r["rating"]),
                    str(r.get("open_hours", "10:00-23:00")),
                    1 if r.get("is_open", True) else 0,
                    int(r.get("price_band", 2)),
                ),
            )

        for d in dishes:
            allergens = d.get("allergens") or []
            conn.execute(
                """
                INSERT OR REPLACE INTO dishes
                    (id, restaurant_id, name, veg_type, jain_friendly, spice_level,
                     allergens_json, price, prep_minutes, rating)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    d["id"],
                    d["restaurant_id"],
                    d["name"],
                    str(d.get("veg_type", "veg")).lower(),
                    1 if d.get("jain_friendly", False) else 0,
                    int(d.get("spice_level", 1)),
                    json.dumps(allergens),
                    int(d["price"]),
                    int(d.get("prep_minutes", 15)),
                    float(d.get("rating", 4.0)),
                ),
            )

        _ensure_demo_user(conn)

        return {
            "restaurants": len(restaurants),
            "dishes": len(dishes),
            "injections_flagged": injections_flagged,
            "seeded": 1,
        }


def _ensure_demo_user(conn: sqlite3.Connection) -> None:
    """Create a default demo user so reviewers can explore immediately."""
    existing = conn.execute("SELECT id FROM users WHERE email = ?", ("demo@twiggy.ai",)).fetchone()
    if existing:
        return
    lat, lng, addr = city_center("Bengaluru")
    conn.execute(
        """
        INSERT INTO users
            (id, email, name, password_hash, address, city, lat, lng, diet, allergens_json, default_budget, is_eval, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
        """,
        (
            "usr_demo_001",
            "demo@twiggy.ai",
            "Ananya (Demo)",
            hash_password("demo1234"),
            addr,
            "Bengaluru",
            lat,
            lng,
            "veg",
            json.dumps(["peanut"]),
            500,
            utc_now_iso(),
        ),
    )


if __name__ == "__main__":
    summary = seed_database(force=True)
    print(f"Seeded Twiggy Genie DB: {summary}")
