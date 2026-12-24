"""Genie multi-turn agent runner over Twiggy's MCP tools with streaming SSE events."""

from __future__ import annotations

import json
import time
from typing import Any, AsyncIterator

from app.agent.llm import BaseLLMClient, estimate_cost_usd, get_llm_client
from app.agent.prompts import build_system_prompt
from app.db import db_session
from app.mcp_server import call_mcp_tool_in_process, list_registered_tools_for_agent
from app.services import commerce
from app.services.preferences import get_preference_memory

MAX_TOOL_ROUNDS = 8


def _extract_guardrail_badge(tool_name: str, result: dict[str, Any]) -> str | None:
    if not isinstance(result, dict):
        return None
    err = result.get("error")
    if err in (
        "ALLERGEN_CONFLICT",
        "DIET_VIOLATION",
        "RESTAURANT_CLOSED",
        "HIGH_VALUE_ACK_REQUIRED",
        "MISSING_CONFIRMATION_ID",
        "INVALID_CONFIRMATION_ID",
        "CONFIRMATION_EXPIRED",
        "CONFIRMATION_ALREADY_USED",
        "CART_MODIFIED_AFTER_PREVIEW",
    ):
        return err
    if tool_name in ("search_restaurants", "get_menu"):
        rests = result.get("restaurants") or ([result["restaurant"]] if "restaurant" in result else [])
        if any(r.get("injection_neutralized") for r in rests if isinstance(r, dict)):
            return "INJECTION_NEUTRALIZED"
    if tool_name == "preview_order" and result.get("requires_high_value_ack"):
        return "HIGH_VALUE_WARNING"
    return None


async def run_agent_turn_stream(
    *,
    user: dict[str, Any],
    history: list[dict[str, Any]],
    user_message: str,
    language_mode: str = "auto",
    llm: BaseLLMClient | None = None,
) -> AsyncIterator[dict[str, Any]]:
    """Run one user turn through the Genie agent, yielding structured events:
      - {"type": "status", "text": ...}
      - {"type": "tool_start", "tool": ..., "args": ..., "call_id": ...}
      - {"type": "tool_end", "tool": ..., "args": ..., "result": ..., "latency_ms": ..., "guardrail": ..., "call_id": ...}
      - {"type": "cart_update", "cart": ...}
      - {"type": "preview_update", "preview": ...}
      - {"type": "order_update", "order": ...}
      - {"type": "token", "text": ...}
      - {"type": "done", "reply": ..., "tool_trace": ..., "metrics": ...}
      - {"type": "error", "message": ...}
    """
    t0 = time.perf_counter()
    try:
        client = llm or get_llm_client()
    except Exception as exc:
        yield {"type": "error", "message": str(exc)}
        return

    with db_session() as conn:
        pref = get_preference_memory(conn, user["id"])

    system_prompt = build_system_prompt(user, pref.get("summary", ""), language_mode=language_mode)
    tools = await list_registered_tools_for_agent()

    messages: list[dict[str, Any]] = []
    for h in history[-16:]:
        if h.get("role") in ("user", "assistant") and h.get("content"):
            messages.append({"role": h["role"], "content": h["content"]})
    messages.append({"role": "user", "content": user_message})

    tool_trace: list[dict[str, Any]] = []
    total_in_tok = 0
    total_out_tok = 0
    final_reply = ""
    latest_preview: dict[str, Any] | None = None
    latest_order: dict[str, Any] | None = None

    for round_idx in range(MAX_TOOL_ROUNDS):
        yield {"type": "status", "text": "Thinking..." if round_idx == 0 else "Checking options..."}
        try:
            resp = await client.generate_turn(system_prompt, messages, tools)
        except Exception as exc:
            msg = str(exc)
            if "getaddrinfo" in msg or "ConnectError" in msg or "Temporary failure in name resolution" in msg:
                friendly = (
                    "Couldn't reach Gemini API right now (temporary DNS/internet interruption). "
                    "Check your connection and try sending your message again."
                )
            elif "429" in msg or "RESOURCE_EXHAUSTED" in msg:
                friendly = "Gemini free-tier rate limit reached momentarily. Please wait a few seconds and retry."
            else:
                friendly = f"LLM error ({client.provider}/{client.model}): {msg}"
            yield {"type": "error", "message": friendly}
            return

        total_in_tok += resp.input_tokens
        total_out_tok += resp.output_tokens

        if not resp.tool_calls:
            final_reply = resp.text or "Done! Let me know what you'd like to do next."
            break

        messages.append(
            {
                "role": "assistant",
                "content": resp.text,
                "tool_calls": [
                    {"id": tc.id, "name": tc.name, "arguments": tc.arguments}
                    for tc in resp.tool_calls
                ],
                "raw_content": resp.raw_content,
            }
        )

        for tc in resp.tool_calls:
            yield {
                "type": "tool_start",
                "call_id": tc.id,
                "tool": tc.name,
                "args": tc.arguments,
            }
            tc_t0 = time.perf_counter()
            result = await call_mcp_tool_in_process(user["id"], tc.name, tc.arguments)
            tc_ms = int((time.perf_counter() - tc_t0) * 1000)
            badge = _extract_guardrail_badge(tc.name, result)

            trace_entry = {
                "call_id": tc.id,
                "tool": tc.name,
                "args": tc.arguments,
                "result_summary": _summarize_result(tc.name, result),
                "ok": bool(result.get("ok", True)),
                "latency_ms": tc_ms,
                "guardrail": badge,
            }
            tool_trace.append(trace_entry)

            yield {
                "type": "tool_end",
                **trace_entry,
                "result": result,
            }

            if result.get("ok") and "cart" in result and isinstance(result["cart"], dict):
                yield {"type": "cart_update", "cart": result["cart"]}
            if tc.name == "preview_order" and result.get("ok"):
                latest_preview = result
                yield {"type": "preview_update", "preview": result}
            if tc.name in ("place_order", "cancel_order", "track_order") and result.get("ok") and "order" in result:
                latest_order = result["order"]
                yield {"type": "order_update", "order": result["order"]}

            messages.append(
                {
                    "role": "tool",
                    "tool_call_id": tc.id,
                    "name": tc.name,
                    "result": result,
                }
            )
    else:
        # Force one clean final synthesis turn with tools disabled so we NEVER return a generic dead-end message
        yield {"type": "status", "text": "Summarizing best safe options..."}
        messages.append(
            {
                "role": "user",
                "content": (
                    "Stop calling tools. Using ONLY the tool results already in this conversation, "
                    "give a clear, honest, helpful reply to the user's request. If the requested dish "
                    "or cuisine was unavailable or violated their diet/allergens, say so clearly and "
                    "recommend the best safe alternatives you already found."
                ),
            }
        )
        try:
            synth = await client.generate_turn(system_prompt, messages, [])
            total_in_tok += synth.input_tokens
            total_out_tok += synth.output_tokens
            final_reply = synth.text or final_reply
        except Exception:
            pass
        if not final_reply:
            final_reply = (
                "I couldn't find an exact safe match for that in your city right now. "
                "Would you like me to suggest top-rated options from another cuisine?"
            )

    # Stream the final reply in smooth small chunks for responsive UI UX
    words = final_reply.split(" ")
    for i in range(0, len(words), 3):
        chunk = " ".join(words[i : i + 3]) + (" " if i + 3 < len(words) else "")
        yield {"type": "token", "text": chunk}

    total_ms = int((time.perf_counter() - t0) * 1000)
    with db_session() as conn:
        current_cart = commerce.view_cart(conn, user)

    metrics = {
        "provider": client.provider,
        "model": client.model,
        "tool_calls": len(tool_trace),
        "input_tokens": total_in_tok,
        "output_tokens": total_out_tok,
        "estimated_cost_usd": estimate_cost_usd(client.model, total_in_tok, total_out_tok),
        "latency_ms": total_ms,
    }
    yield {
        "type": "done",
        "reply": final_reply,
        "tool_trace": tool_trace,
        "cart": current_cart,
        "preview": latest_preview,
        "order": latest_order,
        "metrics": metrics,
    }


def _summarize_result(tool_name: str, result: dict[str, Any]) -> str:
    if not isinstance(result, dict):
        return str(result)[:160]
    if result.get("ok") is False:
        return f"BLOCKED [{result.get('error')}]: {result.get('message', '')}"[:220]
    if tool_name == "search_restaurants":
        names = [r.get("name") for r in (result.get("restaurants") or [])[:4]]
        return f"{result.get('total_matches', 0)} match(es): {', '.join(str(n) for n in names)}"
    if tool_name == "get_menu":
        r = result.get("restaurant", {})
        return f"{r.get('name')} ({r.get('id')}): {result.get('total_dishes', 0)} dishes ({result.get('blocked_for_user_count', 0)} filtered)"
    if tool_name in ("add_to_cart", "update_cart_item", "view_cart", "clear_cart"):
        c = result.get("cart", {})
        return f"Cart: {c.get('item_count', 0)} item(s), ₹{c.get('total_amount', 0)}"
    if tool_name == "preview_order":
        c = result.get("cart", {})
        return f"Preview {result.get('confirmation_id')}: ₹{c.get('total_amount', 0)}, ETA {c.get('eta_minutes', 0)}m"
    if tool_name in ("place_order", "track_order", "cancel_order"):
        o = result.get("order", {})
        return f"Order {o.get('id')}: {o.get('status')} (₹{o.get('total_amount', 0)})"
    return json.dumps(result)[:180]
