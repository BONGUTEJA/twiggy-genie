"""Streaming chat endpoints for the Genie web agent (G1)."""

from __future__ import annotations

import json
import secrets
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse

from app.agent.runner import run_agent_turn_stream
from app.db import db_session, parse_json_list
from app.models import ChatRequest
from app.routes.deps import get_current_user
from app.security import utc_now_iso

router = APIRouter(prefix="/api", tags=["chat"])


@router.get("/conversations")
def list_conversations(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    with db_session() as conn:
        rows = conn.execute(
            """
            SELECT id, title, language_mode, created_at, updated_at
            FROM conversations
            WHERE user_id = ?
            ORDER BY updated_at DESC
            LIMIT 30
            """,
            (user["id"],),
        ).fetchall()
    return {
        "conversations": [dict(r) for r in rows],
    }


@router.get("/conversations/{conversation_id}/messages")
def get_messages(conversation_id: str, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    with db_session() as conn:
        conv = conn.execute(
            "SELECT * FROM conversations WHERE id = ? AND user_id = ?",
            (conversation_id, user["id"]),
        ).fetchone()
        if not conv:
            raise HTTPException(status_code=404, detail="Conversation not found.")
        rows = conn.execute(
            """
            SELECT id, role, content, tool_trace_json, created_at
            FROM chat_messages
            WHERE conversation_id = ?
            ORDER BY id ASC
            """,
            (conversation_id,),
        ).fetchall()
    return {
        "conversation": dict(conv),
        "messages": [
            {
                "id": r["id"],
                "role": r["role"],
                "content": r["content"],
                "tool_trace": parse_json_list(r["tool_trace_json"]),
                "created_at": r["created_at"],
            }
            for r in rows
        ],
    }


@router.post("/chat/stream")
async def chat_stream(
    payload: ChatRequest,
    user: dict[str, Any] = Depends(get_current_user),
):
    """Stream Genie agent replies, live tool-call traces, and cart/order updates over SSE."""
    now = utc_now_iso()
    conv_id = payload.conversation_id

    with db_session() as conn:
        if conv_id:
            conv = conn.execute(
                "SELECT * FROM conversations WHERE id = ? AND user_id = ?",
                (conv_id, user["id"]),
            ).fetchone()
            if not conv:
                raise HTTPException(status_code=404, detail="Conversation not found.")
        else:
            conv_id = f"conv_{secrets.token_hex(6)}"
            title = payload.message.strip()[:48] or "New Order Chat"
            conn.execute(
                """
                INSERT INTO conversations (id, user_id, title, language_mode, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (conv_id, user["id"], title, payload.language_mode, now, now),
            )

        hist_rows = conn.execute(
            "SELECT role, content FROM chat_messages WHERE conversation_id = ? ORDER BY id ASC",
            (conv_id,),
        ).fetchall()
        history = [{"role": r["role"], "content": r["content"]} for r in hist_rows]

        conn.execute(
            """
            INSERT INTO chat_messages (conversation_id, role, content, tool_trace_json, created_at)
            VALUES (?, 'user', ?, '[]', ?)
            """,
            (conv_id, payload.message.strip(), now),
        )
        conn.execute("UPDATE conversations SET updated_at = ? WHERE id = ?", (now, conv_id))

    async def sse_gen():
        yield f"data: {json.dumps({'type': 'meta', 'conversation_id': conv_id})}\n\n"
        async for event in run_agent_turn_stream(
            user=user,
            history=history,
            user_message=payload.message.strip(),
            language_mode=payload.language_mode,
        ):
            if event["type"] == "done":
                with db_session() as conn:
                    t = utc_now_iso()
                    conn.execute(
                        """
                        INSERT INTO chat_messages (conversation_id, role, content, tool_trace_json, created_at)
                        VALUES (?, 'assistant', ?, ?, ?)
                        """,
                        (conv_id, event["reply"], json.dumps(event["tool_trace"]), t),
                    )
                    conn.execute("UPDATE conversations SET updated_at = ? WHERE id = ?", (t, conv_id))
            yield f"data: {json.dumps(event)}\n\n"

    return StreamingResponse(
        sse_gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
