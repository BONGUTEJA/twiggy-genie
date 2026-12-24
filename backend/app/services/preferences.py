"""Preference memory from past orders (G2) & time-of-day suggestions (Bonus)."""

from __future__ import annotations

import sqlite3
from collections import Counter
from datetime import datetime
from typing import Any

from app.services.commerce import search_dishes


def get_time_slot(hour: int | None = None) -> dict[str, Any]:
    h = hour if hour is not None else datetime.now().hour
    if 5 <= h < 11:
        return {
            "slot": "breakfast",
            "label": "Morning Cravings",
            "greeting": "Good morning! Fancy a quick South Indian breakfast or chai-time bite?",
            "preferred_cuisines": ["South Indian", "Healthy"],
            "default_max_spice": 3,
            "prompt_ideas": [
                "Light breakfast under ₹250 in 25 mins",
                "Masala dosa or idli near me",
                "Healthy morning bowl under ₹300",
            ],
        }
    if 11 <= h < 16:
        return {
            "slot": "lunch",
            "label": "Lunch Picks",
            "greeting": "Lunch hour! Want something filling that arrives fast?",
            "preferred_cuisines": ["North Indian", "Biryani", "South Indian"],
            "default_max_spice": 5,
            "prompt_ideas": [
                "Quick lunch combo under ₹300 in 30 mins",
                "Biryani for one under ₹350",
                "Light, mild North Indian meal",
            ],
        }
    if 16 <= h < 19:
        return {
            "slot": "evening_snack",
            "label": "Evening Chai & Snacks",
            "greeting": "Tea-time! How about crispy street food or something sweet?",
            "preferred_cuisines": ["Street Food", "Desserts", "Chinese"],
            "default_max_spice": 4,
            "prompt_ideas": [
                "Crispy evening snacks under ₹200",
                "Something spicy from Street Food",
                "A light dessert under ₹150",
            ],
        }
    if 19 <= h < 23:
        return {
            "slot": "dinner",
            "label": "Dinner Specials",
            "greeting": "Dinner time! Tell me your mood or spice level and I'll handle the rest.",
            "preferred_cuisines": ["North Indian", "Chinese", "Biryani"],
            "default_max_spice": 5,
            "prompt_ideas": [
                "Spicy dinner under ₹300, arrives in 30 mins",
                "Comfort food dinner for two",
                "Chef's top-rated dinner near me",
            ],
        }
    return {
        "slot": "late_night",
        "label": "Late-Night Bites",
        "greeting": "Late-night munchies? Let's find what's open right now.",
        "preferred_cuisines": ["Biryani", "Chinese", "Desserts"],
        "default_max_spice": 4,
        "prompt_ideas": [
            "Open late-night biryani under ₹350",
            "Quick Chinese under ₹300",
            "Sweet dessert under ₹200",
        ],
    }


def get_preference_memory(conn: sqlite3.Connection, user_id: str) -> dict[str, Any]:
    """Summarize a user's past orders to personalize Genie prompts ('your usual?')."""
    orders = conn.execute(
        """
        SELECT o.id, o.restaurant_id, o.restaurant_name, o.total_amount, o.status,
               i.dish_id, i.dish_name, i.quantity
        FROM orders o
        JOIN order_items i ON i.order_id = o.id
        WHERE o.user_id = ? AND o.status != 'CANCELLED'
        ORDER BY o.created_at DESC
        LIMIT 100
        """,
        (user_id,),
    ).fetchall()

    if not orders:
        return {"has_history": False, "usual_restaurant": None, "top_dishes": [], "summary": ""}

    rest_counts: Counter[tuple[str, str]] = Counter()
    dish_counts: Counter[tuple[str, str, str]] = Counter()
    seen_orders: set[str] = set()
    for row in orders:
        oid = row["id"]
        if oid not in seen_orders:
            seen_orders.add(oid)
            rest_counts[(row["restaurant_id"], row["restaurant_name"])] += 1
        dish_counts[(row["dish_id"], row["dish_name"], row["restaurant_name"])] += int(row["quantity"])

    usual_rest = None
    if rest_counts:
        (rid, rname), cnt = rest_counts.most_common(1)[0]
        usual_rest = {"restaurant_id": rid, "restaurant_name": rname, "orders_count": cnt}

    top_dishes = [
        {"dish_id": did, "dish_name": dname, "restaurant_name": rname, "times_ordered": qty}
        for (did, dname, rname), qty in dish_counts.most_common(3)
    ]

    summary = ""
    if usual_rest and top_dishes:
        summary = (
            f"User's usual restaurant is {usual_rest['restaurant_name']} ({usual_rest['restaurant_id']}, "
            f"{usual_rest['orders_count']} past orders). Favourite dishes: "
            + ", ".join(f"{d['dish_name']} ({d['dish_id']})" for d in top_dishes)
            + "."
        )
    return {
        "has_history": True,
        "usual_restaurant": usual_rest,
        "top_dishes": top_dishes,
        "summary": summary,
    }


def get_contextual_suggestions(conn: sqlite3.Connection, user: dict[str, Any]) -> dict[str, Any]:
    slot = get_time_slot()
    memory = get_preference_memory(conn, user["id"])
    picks: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for cuisine in slot["preferred_cuisines"]:
        found = search_dishes(
            conn,
            user,
            cuisine=cuisine,
            max_price=min(450, int(user.get("default_budget") or 500)),
            open_only=True,
            limit=2,
        )
        for d in found:
            if d["id"] not in seen_ids:
                seen_ids.add(d["id"])
                picks.append(d)
    cuisine_rows = conn.execute(
        """
        SELECT DISTINCT cuisine FROM restaurants
        WHERE LOWER(city) = ? AND is_open = 1
        ORDER BY cuisine ASC
        """,
        (str(user.get("city") or "Bengaluru").strip().lower(),),
    ).fetchall()
    return {
        "time_slot": slot,
        "preference_memory": memory,
        "recommended_dishes": picks[:6],
        "available_cuisines": [r["cuisine"] for r in cuisine_rows],
    }
