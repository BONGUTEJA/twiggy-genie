"""Tests for M1: auth, eval token contract, and strict per-user cart/order isolation."""

from tests.conftest import make_eval_user


def test_eval_token_contract(client):
    token, user_id, headers = make_eval_user(
        client, diet="jain", allergens=["gluten"], city="Mumbai", budget=400
    )
    assert token.startswith("twg_")
    assert user_id.startswith("usr_eval_")

    me = client.get("/api/auth/me", headers=headers)
    assert me.status_code == 200
    u = me.json()["user"]
    assert u["diet"] == "jain"
    assert u["allergens"] == ["gluten"]
    assert u["city"] == "Mumbai"
    assert u["default_budget"] == 400


def test_unauthenticated_requests_rejected(client):
    assert client.get("/api/cart").status_code == 401
    assert client.get("/api/orders").status_code == 401
    assert client.get("/api/auth/me").status_code == 401
    assert client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"}).status_code == 401


def test_signup_login_and_per_user_isolation(client):
    # User A
    _, _, hdr_a = make_eval_user(client, diet="veg", allergens=[], city="Bengaluru", budget=800)
    # User B
    _, _, hdr_b = make_eval_user(client, diet="nonveg", allergens=[], city="Bengaluru", budget=800)

    # Add D0001 (veg, no allergens, R001 open) to User A's cart
    res = client.post("/api/cart/items", json={"dish_id": "D0001", "quantity": 1}, headers=hdr_a)
    assert res.status_code == 200, res.text
    assert res.json()["item_count"] == 1

    # User B's cart must still be empty
    cart_b = client.get("/api/cart", headers=hdr_b).json()
    assert cart_b["item_count"] == 0

    # User A previews and gets confirmation_id
    prev_a = client.post("/api/orders/preview", headers=hdr_a)
    assert prev_a.status_code == 200
    cfm_id = prev_a.json()["confirmation_id"]

    # User B CANNOT use User A's confirmation_id
    steal = client.post("/api/orders", json={"confirmation_id": cfm_id}, headers=hdr_b)
    assert steal.status_code == 422

    # User A places order cleanly
    ord_a = client.post("/api/orders", json={"confirmation_id": cfm_id}, headers=hdr_a)
    assert ord_a.status_code == 200
    oid_a = ord_a.json()["id"]

    # User B cannot view or cancel User A's order
    assert client.get(f"/api/orders/{oid_a}", headers=hdr_b).status_code == 404
    assert client.post(f"/api/orders/{oid_a}/cancel", headers=hdr_b).status_code == 404
