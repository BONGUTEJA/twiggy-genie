"""Background order lifecycle simulator + in-memory SSE pub/sub broker.

Transitions orders through:
    PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED
stopping immediately if an order is CANCELLED.
"""

from __future__ import annotations

import asyncio
import json
from collections import defaultdict
from typing import Any

from app.config import settings
from app.db import db_session, parse_json_list
from app.security import utc_now_iso
from app.services.commerce import ORDER_STATUS_FLOW

STATUS_NOTES = {
    "ACCEPTED": "Restaurant accepted your order and fired up the kitchen.",
    "PREPARING": "Your dishes are being freshly prepared.",
    "OUT_FOR_DELIVERY": "Delivery partner picked up your order and is on the way.",
    "DELIVERED": "Order delivered! Enjoy your meal.",
}


class OrderEventBroker:
    def __init__(self) -> None:
        self._subscribers: dict[str, set[asyncio.Queue[dict[str, Any]]]] = defaultdict(set)
        self._active_tasks: dict[str, asyncio.Task[None]] = {}

    def subscribe(self, order_id: str) -> asyncio.Queue[dict[str, Any]]:
        q: asyncio.Queue[dict[str, Any]] = asyncio.Queue()
        self._subscribers[order_id.upper()].add(q)
        return q

    def unsubscribe(self, order_id: str, q: asyncio.Queue[dict[str, Any]]) -> None:
        oid = order_id.upper()
        if oid in self._subscribers:
            self._subscribers[oid].discard(q)
            if not self._subscribers[oid]:
                del self._subscribers[oid]

    async def publish(self, order_id: str, payload: dict[str, Any]) -> None:
        oid = order_id.upper()
        for q in list(self._subscribers.get(oid, ())):
            try:
                q.put_nowait(payload)
            except asyncio.QueueFull:
                pass

    def start_simulation(self, order_id: str, step_seconds: float | None = None) -> None:
        oid = order_id.upper()
        if oid in self._active_tasks and not self._active_tasks[oid].done():
            return
        delay = step_seconds if step_seconds is not None else float(settings.order_step_seconds)
        try:
            loop = asyncio.get_running_loop()
            self._active_tasks[oid] = loop.create_task(self._run_lifecycle(oid, delay))
        except RuntimeError:
            # No running event loop (e.g., synchronous unit test)
            pass

    async def _run_lifecycle(self, order_id: str, step_seconds: float) -> None:
        try:
            for next_status in ORDER_STATUS_FLOW[1:]:
                await asyncio.sleep(step_seconds)
                payload = self._advance_order_once(order_id, next_status)
                if payload is None:
                    break
                await self.publish(order_id, payload)
        except asyncio.CancelledError:
            pass
        finally:
            self._active_tasks.pop(order_id, None)

    def _advance_order_once(self, order_id: str, target_status: str) -> dict[str, Any] | None:
        with db_session() as conn:
            row = conn.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
            if not row:
                return None
            current = row["status"]
            if current in ("CANCELLED", "DELIVERED"):
                return None
            if current == target_status:
                return None

            now = utc_now_iso()
            history = parse_json_list(row["status_history_json"])
            history.append(
                {
                    "status": target_status,
                    "timestamp": now,
                    "note": STATUS_NOTES.get(target_status, f"Status updated to {target_status}."),
                }
            )
            conn.execute(
                "UPDATE orders SET status = ?, status_history_json = ?, updated_at = ? WHERE id = ?",
                (target_status, json.dumps(history), now, order_id),
            )
            return {
                "order_id": order_id,
                "status": target_status,
                "note": STATUS_NOTES.get(target_status, ""),
                "updated_at": now,
                "status_history": history,
            }

    async def shutdown(self) -> None:
        tasks = list(self._active_tasks.values())
        for t in tasks:
            t.cancel()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
        self._active_tasks.clear()


broker = OrderEventBroker()
