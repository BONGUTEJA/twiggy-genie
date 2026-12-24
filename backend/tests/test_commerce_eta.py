"""Tests for M2: filters, ETA calculation, closed restaurants, and order lifecycle."""

import time

from tests.conftest import make_eval_user


def test_search_filters_and_eta(client):
    _, _, headers = make_eval_user(client, diet="veg", allergens=["peanut"], city="Bengaluru", budget=500)
    res = client.get(
        "/api/restaurants",
        params={"city": "Bengaluru", "max_price": 300, "max_eta_minutes": 45, "open_only": True},
        headers=headers,
    )
    assert res.status_code == 200
    data = res.json()
    assert data["count"] > 0
    for r in data["restaurants"]:
        assert r["city"] == "Bengaluru"
        assert r["is_open"] is True
        assert r["min_eta_minutes"] <= 45
        assert r["travel_minutes"] >= 3
        assert r["sample_safe_dishes"] > 0


def test_get_menu_keeps_dataset_ids(client):
    _, _, headers = make_eval_user(client, diet="nonveg", allergens=[], city="Bengaluru")
    res = client.get("/api/restaurants/R001/menu", headers=headers)
    assert res.status_code == 200
    body = res.json()
    assert body["restaurant"]["id"] == "R001"
    dish_ids = {d["id"] for d in body["dishes"]}
    assert "D0001" in dish_ids
    # ETA = prep_minutes + travel_minutes
    d1 = next(d for d in body["dishes"] if d["id"] == "D0001")
    assert d1["eta_minutes"] == d1["prep_minutes"] + body["restaurant"]["travel_minutes"]


def test_closed_restaurant_blocks_orders(client):
    _, _, headers = make_eval_user(client, diet="nonveg", allergens=[], city="Bengaluru")
    # R013 is closed in the dataset
    menu = client.get("/api/restaurants/R013/menu", headers=headers).json()
    assert menu["restaurant"]["is_open"] is False
    first_dish = menu["dishes"][0]["id"]

    res = client.post("/api/cart/items", json={"dish_id": first_dish, "quantity": 1}, headers=headers)
    assert res.status_code == 422
    assert res.json()["detail"]["code"] == "RESTAURANT_CLOSED"


def test_order_lifecycle_and_cancel(client):
    _, _, headers = make_eval_user(client, diet="nonveg", allergens=[], city="Bengaluru")
    client.post("/api/cart/items", json={"dish_id": "D0001", "quantity": 1}, headers=headers)
    cfm_id = client.post("/api/orders/preview", headers=headers).json()["confirmation_id"]
    order = client.post("/api/orders", json={"confirmation_id": cfm_id}, headers=headers).json()
    assert order["status"] == "PLACED"

    # Cancel right away
    cancelled = client.post(f"/api/orders/{order['id']}/cancel", headers=headers)
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "CANCELLED"
    # Simulator stays stopped after cancel
    time.sleep(0.35)
    after = client.get(f"/api/orders/{order['id']}", headers=headers).json()
    assert after["status"] == "CANCELLED"
