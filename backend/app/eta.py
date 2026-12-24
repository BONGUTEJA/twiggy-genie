"""Distance and ETA calculations for Twiggy Genie.

Formula required by the spec:
    delivery_eta_minutes = dish_prep_minutes + travel_minutes(user_lat/lng, restaurant_lat/lng)
"""

from math import asin, cos, radians, sin, sqrt

# Centroids computed from the 120 restaurants in twiggy_genie_v1
CITY_DEFAULTS: dict[str, tuple[float, float, str]] = {
    "Bengaluru": (12.96801, 77.58710, "Indiranagar, Bengaluru"),
    "Mumbai": (19.05897, 72.87822, "Bandra West, Mumbai"),
    "Delhi": (28.62248, 77.21457, "Connaught Place, New Delhi"),
    "Hyderabad": (17.38923, 78.48036, "Banjara Hills, Hyderabad"),
    "Chennai": (13.06893, 80.27467, "T. Nagar, Chennai"),
    "Pune": (18.51159, 73.87447, "Koregaon Park, Pune"),
}

AVERAGE_CITY_SPEED_KMPH = 22.0
BASE_HANDOFF_MINUTES = 4


def normalize_city(city: str | None) -> str:
    if not city:
        return "Bengaluru"
    c = city.strip().lower()
    for canonical in CITY_DEFAULTS:
        if canonical.lower() == c or c in canonical.lower():
            return canonical
    if c in ("bangalore", "blr"):
        return "Bengaluru"
    if c in ("bombay", "bom"):
        return "Mumbai"
    if c in ("new delhi", "del", "ncr"):
        return "Delhi"
    if c in ("hyd",):
        return "Hyderabad"
    if c in ("madras", "maa"):
        return "Chennai"
    if c in ("pnq",):
        return "Pune"
    return city.strip().title()


def city_center(city: str | None) -> tuple[float, float, str]:
    canonical = normalize_city(city)
    return CITY_DEFAULTS.get(canonical, CITY_DEFAULTS["Bengaluru"])


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    dlat = radians(lat2 - lat1)
    dlng = radians(lng2 - lng1)
    a = sin(dlat / 2) ** 2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(dlng / 2) ** 2
    return 2 * r * asin(sqrt(a))


def travel_minutes(lat1: float, lng1: float, lat2: float, lng2: float) -> tuple[float, int]:
    """Return (distance_km, travel_minutes)."""
    dist_km = haversine_km(lat1, lng1, lat2, lng2)
    # Apply a mild 1.25x road-routing factor over straight-line distance
    road_km = dist_km * 1.25
    minutes = max(3, int(round((road_km / AVERAGE_CITY_SPEED_KMPH) * 60 + BASE_HANDOFF_MINUTES)))
    return round(dist_km, 2), minutes


def delivery_eta(
    prep_minutes: int,
    user_lat: float,
    user_lng: float,
    rest_lat: float,
    rest_lng: float,
) -> dict:
    dist_km, travel_min = travel_minutes(user_lat, user_lng, rest_lat, rest_lng)
    return {
        "distance_km": dist_km,
        "prep_minutes": int(prep_minutes),
        "travel_minutes": travel_min,
        "eta_minutes": int(prep_minutes) + travel_min,
    }


def compute_delivery_fee(distance_km: float, subtotal: int) -> int:
    if subtotal <= 0:
        return 0
    if subtotal >= 599:
        return 0
    return int(min(69, max(20, round(20 + distance_km * 4))))


def compute_taxes(subtotal: int) -> int:
    if subtotal <= 0:
        return 0
    return int(round(subtotal * 0.05))
