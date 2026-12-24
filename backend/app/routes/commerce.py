"""REST endpoints for Twiggy Commerce API (restaurants, menus, cart, orders, suggestions)."""

from __future__ import annotations

import asyncio
import json
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse

from app.db import db_session
from app.guardrails import GuardrailViolationError
from app.models import AddToCartRequest, PlaceOrderRequest, UpdateCartItemRequest
from app.routes.deps import get_current_user
from app.services import commerce
from app.services.preferences import get_contextual_suggestions
from app.services.simulator import broker

router = APIRouter(prefix="/api", tags=["commerce"])


def _handle_domain_error(exc: Exception) -> HTTPException:
    if isinstance(exc, GuardrailViolationError):
        return HTTPException(
            status_code=422,
            detail={"code": exc.code, "message": exc.message, "details": exc.details},
        )
    if isinstance(exc, commerce.CommerceError):
        return HTTPException(
            status_code=exc.status_code,
            detail={"code": exc.code, "message": exc.message},
        )
    raise exc


@router.get("/restaurants")
def api_search_restaurants(
    query: Optional[str] = None,
    city: Optional[str] = None,
    cuisine: Optional[str] = None,
    veg_only: bool = False,
    max_price: Optional[int] = Query(default=None, ge=0),
    min_rating: Optional[float] = Query(default=None, ge=0, le=5),
    max_eta_minutes: Optional[int] = Query(default=None, ge=1),
    min_spice_level: Optional[int] = Query(default=None, ge=0, le=5),
    max_spice_level: Optional[int] = Query(default=None, ge=0, le=5),
    open_only: bool = False,
    limit: int = Query(default=15, ge=1, le=50),
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    with db_session() as conn:
        return commerce.search_restaurants(
            conn,
            user,
            query=query,
            city=city,
            cuisine=cuisine,
            veg_only=veg_only,
            max_price=max_price,
            min_rating=min_rating,
            max_eta_minutes=max_eta_minutes,
            min_spice_level=min_spice_level,
            max_spice_level=max_spice_level,
            open_only=open_only,
            limit=limit,
        )


@router.get("/restaurants/{restaurant_id}/menu")
def api_get_menu(
    restaurant_id: str,
    safe_only: bool = False,
    query: Optional[str] = None,
    max_price: Optional[int] = None,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        with db_session() as conn:
            return commerce.get_menu(
                conn,
                user,
                restaurant_id,
                safe_only=safe_only,
                query=query,
                max_price=max_price,
            )
    except Exception as exc:
        raise _handle_domain_error(exc)


@router.get("/suggestions")
def api_suggestions(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    with db_session() as conn:
        return get_contextual_suggestions(conn, user)


@router.get("/cart")
def api_view_cart(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    with db_session() as conn:
        return commerce.view_cart(conn, user)


@router.post("/cart/items")
def api_add_to_cart(
    payload: AddToCartRequest,
    replace_other_restaurant: bool = False,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        with db_session() as conn:
            return commerce.add_to_cart(
                conn,
                user,
                payload.dish_id,
                payload.quantity,
                replace_other_restaurant=replace_other_restaurant,
                source="api",
            )
    except Exception as exc:
        raise _handle_domain_error(exc)


@router.put("/cart/items/{dish_id}")
def api_update_cart_item(
    dish_id: str,
    payload: UpdateCartItemRequest,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        with db_session() as conn:
            return commerce.update_cart_item(conn, user, dish_id, payload.quantity)
    except Exception as exc:
        raise _handle_domain_error(exc)


@router.delete("/cart")
def api_clear_cart(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    with db_session() as conn:
        return commerce.clear_cart(conn, user)


@router.post("/orders/preview")
def api_preview_order(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    try:
        with db_session() as conn:
            return commerce.preview_order(conn, user, source="api")
    except Exception as exc:
        raise _handle_domain_error(exc)


@router.post("/orders")
async def api_place_order(
    payload: PlaceOrderRequest,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        with db_session() as conn:
            order = commerce.place_order(
                conn,
                user,
                payload.confirmation_id,
                confirm_high_value=payload.confirm_high_value,
                source="api",
            )
        broker.start_simulation(order["id"])
        return order
    except Exception as exc:
        raise _handle_domain_error(exc)


@router.get("/orders")
def api_list_orders(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    with db_session() as conn:
        return {"orders": commerce.list_orders(conn, user)}


@router.get("/orders/{order_id}")
def api_get_order(order_id: str, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    try:
        with db_session() as conn:
            return commerce.get_order(conn, user, order_id)
    except Exception as exc:
        raise _handle_domain_error(exc)


@router.post("/orders/{order_id}/cancel")
async def api_cancel_order(order_id: str, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    try:
        with db_session() as conn:
            order = commerce.cancel_order(conn, user, order_id)
        await broker.publish(
            order["id"],
            {
                "order_id": order["id"],
                "status": order["status"],
                "note": "Order cancelled by user.",
                "updated_at": order["updated_at"],
                "status_history": order["status_history"],
            },
        )
        return order
    except Exception as exc:
        raise _handle_domain_error(exc)


@router.get("/orders/{order_id}/stream")
async def api_stream_order(
    order_id: str,
    token: Optional[str] = Query(default=None),
    user_hdr: Optional[str] = Query(default=None, include_in_schema=False),
):
    """SSE stream pushing real-time order status updates (G3)."""
    from app.security import resolve_user_by_token

    if not token:
        raise HTTPException(status_code=401, detail="Query param ?token= is required for SSE order tracking.")
    with db_session() as conn:
        user = resolve_user_by_token(conn, token)
        if not user:
            raise HTTPException(status_code=401, detail="Invalid or expired token.")
        try:
            initial = commerce.get_order(conn, user, order_id)
        except Exception as exc:
            raise _handle_domain_error(exc)

    async def event_gen():
        q = broker.subscribe(initial["id"])
        try:
            yield f"data: {json.dumps(initial)}\n\n"
            if initial["status"] in ("DELIVERED", "CANCELLED"):
                return
            while True:
                try:
                    update = await asyncio.wait_for(q.get(), timeout=20.0)
                    yield f"data: {json.dumps(update)}\n\n"
                    if update.get("status") in ("DELIVERED", "CANCELLED"):
                        break
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            broker.unsubscribe(initial["id"], q)

    return StreamingResponse(
        event_gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/guardrails/events")
def api_guardrail_events(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    """Show recent guardrail enforcement events for this user (transparency & debugging)."""
    with db_session() as conn:
        rows = conn.execute(
            """
            SELECT id, rule, detail, source, created_at
            FROM guardrail_events
            WHERE user_id = ? OR user_id IS NULL
            ORDER BY id DESC
            LIMIT 25
            """,
            (user["id"],),
        ).fetchall()
    return {
        "events": [
            {
                "id": r["id"],
                "rule": r["rule"],
                "detail": r["detail"],
                "source": r["source"],
                "created_at": r["created_at"],
            }
            for r in rows
        ]
    }
