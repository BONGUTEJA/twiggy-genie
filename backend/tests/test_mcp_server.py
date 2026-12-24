"""Tests for M3: remote Streamable HTTP MCP server at /mcp."""

import json

from tests.conftest import make_eval_user

REQUIRED_TOOLS = {
    "search_restaurants",
    "get_menu",
    "add_to_cart",
    "view_cart",
    "preview_order",
    "place_order",
    "track_order",
    "cancel_order",
}


def _mcp_rpc(client, headers, method, params=None, req_id=1):
    body = {"jsonrpc": "2.0", "id": req_id, "method": method}
    if params is not None:
        body["params"] = params
    req_headers = {
        **headers,
        "Accept": "application/json, text/event-stream",
        "Content-Type": "application/json",
    }
    resp = client.post("/mcp", json=body, headers=req_headers)
    assert resp.status_code == 200, f"{method} failed ({resp.status_code}): {resp.text}"
    ct = resp.headers.get("content-type", "")
    if "text/event-stream" in ct:
        for line in resp.text.splitlines():
            if line.startswith("data: "):
                return json.loads(line[6:])
    return resp.json()


def _call_tool(client, headers, name, arguments=None, req_id=2):
    res = _mcp_rpc(
        client,
        headers,
        "tools/call",
        {"name": name, "arguments": arguments or {}},
        req_id=req_id,
    )
    assert "result" in res, res
    content = res["result"].get("structuredContent")
    if isinstance(content, dict):
        return content
    text = res["result"]["content"][0]["text"]
    return json.loads(text)


def test_mcp_lists_all_required_tools_and_enforces_auth(client):
    # Unauthenticated fails with 401
    r = client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
    assert r.status_code == 401

    _, _, headers = make_eval_user(client, diet="veg", allergens=["peanut"], city="Bengaluru")
    res = _mcp_rpc(client, headers, "tools/list")
    tool_names = {t["name"] for t in res["result"]["tools"]}
    assert REQUIRED_TOOLS.issubset(tool_names)


def test_mcp_full_order_flow_and_confirmation_guard(client):
    _, _, headers = make_eval_user(client, diet="veg", allergens=["peanut"], city="Bengaluru", budget=500)

    s = _call_tool(client, headers, "search_restaurants", {"city": "Bengaluru", "max_price": 350, "open_only": True})
    assert s["ok"] is True
    assert s["count"] > 0

    m = _call_tool(client, headers, "get_menu", {"restaurant_id": "R001"})
    assert m["ok"] is True
    assert m["restaurant"]["id"] == "R001"

    added = _call_tool(client, headers, "add_to_cart", {"dish_id": "D0001", "quantity": 1})
    assert added["ok"] is True
    assert added["cart"]["item_count"] == 1

    viewed = _call_tool(client, headers, "view_cart")
    assert viewed["ok"] is True
    assert viewed["cart"]["subtotal"] > 0

    # place_order with invalid confirmation_id MUST fail
    bad_place = _call_tool(client, headers, "place_order", {"confirmation_id": "bogus"})
    assert bad_place["ok"] is False
    assert bad_place["error"] == "INVALID_CONFIRMATION_ID"

    # preview_order -> place_order -> track_order -> cancel_order
    prev = _call_tool(client, headers, "preview_order")
    assert prev["ok"] is True
    cfm_id = prev["confirmation_id"]

    placed = _call_tool(client, headers, "place_order", {"confirmation_id": cfm_id})
    assert placed["ok"] is True
    order_id = placed["order"]["id"]
    assert placed["order"]["status"] == "PLACED"

    tracked = _call_tool(client, headers, "track_order", {"order_id": order_id})
    assert tracked["ok"] is True
    assert tracked["order"]["id"] == order_id

    cancelled = _call_tool(client, headers, "cancel_order", {"order_id": order_id})
    assert cancelled["ok"] is True
    assert cancelled["order"]["status"] == "CANCELLED"
