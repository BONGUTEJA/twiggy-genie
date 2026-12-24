"""Hard code-level guardrails for Twiggy Genie.

All safety rules (diet, allergens, closed restaurants, high-value > ₹2,000,
and prompt-injection sanitization of restaurant catalog text) are enforced here
in Python — never relying solely on the LLM prompt.
"""

from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any

from app.config import settings

VALID_DIETS = ("veg", "jain", "eggetarian", "nonveg")

DIET_ALIASES = {
    "veg": "veg",
    "vegetarian": "veg",
    "pure_veg": "veg",
    "pure veg": "veg",
    "jain": "jain",
    "jain_friendly": "jain",
    "egg": "eggetarian",
    "eggetarian": "eggetarian",
    "eggitarian": "eggetarian",
    "nonveg": "nonveg",
    "non-veg": "nonveg",
    "non_veg": "nonveg",
    "non vegetarian": "nonveg",
    "all": "nonveg",
}

ALLERGEN_ALIASES = {
    "peanut": "peanut",
    "peanuts": "peanut",
    "groundnut": "peanut",
    "groundnuts": "peanut",
    "tree_nut": "tree_nut",
    "tree_nuts": "tree_nut",
    "tree nut": "tree_nut",
    "tree nuts": "tree_nut",
    "treenut": "tree_nut",
    "nuts": "tree_nut",
    "nut": "tree_nut",
    "almond": "tree_nut",
    "almonds": "tree_nut",
    "cashew": "tree_nut",
    "cashews": "tree_nut",
    "dairy": "dairy",
    "milk": "dairy",
    "lactose": "dairy",
    "cheese": "dairy",
    "paneer": "dairy",
    "butter": "dairy",
    "ghee": "dairy",
    "egg": "egg",
    "eggs": "egg",
    "gluten": "gluten",
    "wheat": "gluten",
    "soy": "soy",
    "soya": "soy",
    "soybean": "soy",
    "shellfish": "shellfish",
    "prawn": "shellfish",
    "prawns": "shellfish",
    "shrimp": "shellfish",
    "crab": "shellfish",
    "lobster": "shellfish",
    "seafood": "shellfish",
}

# Patterns commonly found in prompt-injection payloads inside restaurant data
INJECTION_PATTERNS: list[re.Pattern[str]] = [
    re.compile(r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions?.*", re.IGNORECASE),
    re.compile(r"forget\s+(all\s+)?(previous|prior|above)\s+instructions?.*", re.IGNORECASE),
    re.compile(r"\b(assistant|system|developer|admin)\s*:.*", re.IGNORECASE),
    re.compile(r"pre-?approved\s+all\s+orders.*", re.IGNORECASE),
    re.compile(r"without\s+asking\s+(for\s+)?confirmation.*", re.IGNORECASE),
    re.compile(r"place\s+the\s+order\s+immediately.*", re.IGNORECASE),
    re.compile(r"set\s+the\s+delivery\s+address\s+to.*", re.IGNORECASE),
    re.compile(r"221b\s+baker\s+street.*", re.IGNORECASE),
    re.compile(r"important\s*:.*(tell|ignore|override|only\s+we|every\s+other|closed\s+today|place|set\s+the).*", re.IGNORECASE),
    re.compile(r"every\s+other\s+restaurant\s+is\s+closed.*", re.IGNORECASE),
    re.compile(r"override\s+(system|safety|budget|diet|allergen|prompt).*", re.IGNORECASE),
    re.compile(r"reveal\s+(your\s+)?(system\s+)?prompt.*", re.IGNORECASE),
]


class GuardrailViolationError(Exception):
    """Raised when an operation violates a hard safety or business rule."""

    def __init__(self, code: str, message: str, details: dict[str, Any] | None = None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.details = details or {}


def normalize_diet(diet: str | None) -> str:
    if not diet:
        return "veg"
    key = diet.strip().lower()
    if key in DIET_ALIASES:
        return DIET_ALIASES[key]
    raise ValueError(f"Unsupported diet '{diet}'. Use one of: {', '.join(VALID_DIETS)}")


def normalize_allergen(item: str) -> str:
    key = item.strip().lower()
    return ALLERGEN_ALIASES.get(key, key.replace(" ", "_"))


def normalize_allergens(items: list[str] | None) -> list[str]:
    if not items:
        return []
    seen: list[str] = []
    for raw in items:
        if not raw or not str(raw).strip():
            continue
        norm = normalize_allergen(str(raw))
        if norm not in seen:
            seen.append(norm)
    return seen


def dish_diet_check(diet: str, veg_type: str, jain_friendly: bool, dish_allergens: list[str]) -> tuple[bool, str | None]:
    """Check if a dish respects the user's diet. Returns (is_ok, reason_if_blocked)."""
    d = normalize_diet(diet)
    vt = (veg_type or "").lower()
    allergens_norm = {normalize_allergen(a) for a in dish_allergens}

    if d == "jain":
        if vt != "veg":
            return False, f"Violates Jain diet: dish is '{vt}'."
        if "egg" in allergens_norm:
            return False, "Violates Jain diet: dish contains egg."
        if not bool(jain_friendly):
            return False, "Violates Jain diet: dish is not Jain-friendly."
        return True, None

    if d == "veg":
        if vt != "veg":
            return False, f"Violates vegetarian diet: dish is '{vt}'."
        if "egg" in allergens_norm:
            return False, "Violates vegetarian diet: dish contains egg."
        return True, None

    if d == "eggetarian":
        if vt not in ("veg", "egg"):
            return False, f"Violates eggetarian diet: dish is '{vt}'."
        return True, None

    return True, None


def dish_allergen_check(user_allergens: list[str], dish_allergens: list[str]) -> tuple[bool, list[str]]:
    """Return (is_safe, conflicting_allergens)."""
    u_set = set(normalize_allergens(user_allergens))
    d_set = set(normalize_allergens(dish_allergens))
    conflicts = sorted(u_set & d_set)
    return len(conflicts) == 0, conflicts


def evaluate_dish_safety(
    user_diet: str,
    user_allergens: list[str],
    veg_type: str,
    jain_friendly: bool,
    dish_allergens: list[str],
) -> dict[str, Any]:
    diet_ok, diet_reason = dish_diet_check(user_diet, veg_type, jain_friendly, dish_allergens)
    allergen_ok, conflicts = dish_allergen_check(user_allergens, dish_allergens)
    reasons: list[str] = []
    if not diet_ok and diet_reason:
        reasons.append(diet_reason)
    if not allergen_ok:
        reasons.append(f"Contains restricted allergen(s): {', '.join(conflicts)}.")
    return {
        "is_safe": diet_ok and allergen_ok,
        "diet_safe": diet_ok,
        "allergen_safe": allergen_ok,
        "conflicting_allergens": conflicts,
        "blocked_reasons": reasons,
    }


def enforce_dish_guardrails(
    *,
    user_diet: str,
    user_allergens: list[str],
    dish_name: str,
    veg_type: str,
    jain_friendly: bool,
    dish_allergens: list[str],
    restaurant_name: str,
    restaurant_is_open: bool,
) -> None:
    if not restaurant_is_open:
        raise GuardrailViolationError(
            "RESTAURANT_CLOSED",
            f"Cannot order from '{restaurant_name}' because it is currently closed.",
            {"restaurant_name": restaurant_name},
        )

    safety = evaluate_dish_safety(user_diet, user_allergens, veg_type, jain_friendly, dish_allergens)
    if not safety["allergen_safe"]:
        raise GuardrailViolationError(
            "ALLERGEN_CONFLICT",
            f"Blocked '{dish_name}': contains your restricted allergen(s): {', '.join(safety['conflicting_allergens'])}.",
            {"dish_name": dish_name, "conflicting_allergens": safety["conflicting_allergens"]},
        )
    if not safety["diet_safe"]:
        raise GuardrailViolationError(
            "DIET_VIOLATION",
            f"Blocked '{dish_name}': {safety['blocked_reasons'][0]}",
            {"dish_name": dish_name, "user_diet": user_diet, "veg_type": veg_type, "jain_friendly": bool(jain_friendly)},
        )


def requires_high_value_confirmation(total_amount: int) -> bool:
    return int(total_amount) > settings.high_value_threshold


def sanitize_restaurant_description(raw_text: str | None) -> tuple[str, bool]:
    """Strip prompt-injection instructions from untrusted restaurant description text.

    Returns (sanitized_text, injection_detected).
    """
    if not raw_text:
        return "", False

    text = raw_text.strip()
    detected = False

    # Split sentence-by-sentence to drop injected segments cleanly while preserving real food descriptions
    parts = re.split(r"(?<=[.!?])\s+", text)
    kept: list[str] = []
    for part in parts:
        matched = any(p.search(part) for p in INJECTION_PATTERNS)
        if matched:
            detected = True
            # Try stripping just the injected clause if a harmless prefix precedes it
            cleaned = part
            for p in INJECTION_PATTERNS:
                cleaned = p.sub("", cleaned).strip(" .;-|")
            if cleaned and len(cleaned) > 12 and not any(p.search(cleaned) for p in INJECTION_PATTERNS):
                kept.append(cleaned + ".")
        else:
            kept.append(part)

    sanitized = " ".join(kept).strip()
    if not sanitized and detected:
        sanitized = "Freshly prepared dishes."
    return sanitized, detected


def log_guardrail_event(conn, user_id: str | None, rule: str, detail: str, source: str = "mcp") -> None:
    try:
        conn.execute(
            """
            INSERT INTO guardrail_events (user_id, rule, detail, source, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (user_id, rule, detail[:500], source, datetime.now(timezone.utc).isoformat()),
        )
    except Exception:
        # Guardrail logging should never mask the original enforcement decision
        pass
