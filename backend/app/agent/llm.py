"""Pluggable LLM abstraction for Twiggy Genie.

Supports:
  1. Gemini API (`google-genai` SDK) — default
  2. Any OpenAI-compatible API (Groq, OpenRouter, OpenAI, Together, Ollama)

Both expose a unified `generate_turn(system_prompt, messages, tools)` contract
returning normalized text + tool calls + token usage for cost tracking (M6).
"""

from __future__ import annotations

import json
import uuid
from dataclasses import dataclass, field
from typing import Any

import httpx

from app.config import settings

# Approximate USD pricing per 1M tokens (used for M6 eval cost estimates)
PRICING_PER_1M_USD: dict[str, tuple[float, float]] = {
    "gemini-3.5-flash-lite": (0.10, 0.40),
    "gemini-3.1-flash-lite": (0.08, 0.30),
    "gemini-3.6-flash": (0.15, 0.60),
    "gemini-3.5-flash": (0.15, 0.60),
    "gemini-2.5-flash": (0.15, 0.60),
    "gemini-2.5-flash-lite": (0.10, 0.40),
    "gemini-2.0-flash": (0.10, 0.40),
    "llama-3.3-70b-versatile": (0.59, 0.79),
    "gpt-4o-mini": (0.15, 0.60),
}


@dataclass
class ToolCall:
    id: str
    name: str
    arguments: dict[str, Any]


@dataclass
class LLMResponse:
    text: str = ""
    tool_calls: list[ToolCall] = field(default_factory=list)
    input_tokens: int = 0
    output_tokens: int = 0
    model: str = ""
    provider: str = ""
    raw_content: Any = None  # Provider-native assistant message content (for thought signatures, etc.)


def estimate_cost_usd(model: str, input_tokens: int, output_tokens: int) -> float:
    in_rate, out_rate = PRICING_PER_1M_USD.get(model, (0.15, 0.60))
    return round((input_tokens * in_rate + output_tokens * out_rate) / 1_000_000, 6)


def _clean_schema_for_gemini(schema: dict[str, Any] | None) -> dict[str, Any]:
    """Strip JSON-schema keys that Gemini function declarations reject."""
    if not schema or not isinstance(schema, dict):
        return {"type": "object", "properties": {}}

    cleaned: dict[str, Any] = {}
    for k, v in schema.items():
        if k in ("$schema", "additionalProperties", "title", "default"):
            continue
        if k == "anyOf" and isinstance(v, list):
            # Collapse Optional[T] represented as anyOf: [{type: T}, {type: null}]
            non_null = [item for item in v if isinstance(item, dict) and item.get("type") != "null"]
            if non_null:
                branch = _clean_schema_for_gemini(non_null[0])
                cleaned.update(branch)
                if len(non_null) < len(v):
                    cleaned["nullable"] = True
            continue
        if k == "properties" and isinstance(v, dict):
            cleaned[k] = {pk: _clean_schema_for_gemini(pv) for pk, pv in v.items()}
        elif k == "items" and isinstance(v, dict):
            cleaned[k] = _clean_schema_for_gemini(v)
        elif k == "type" and isinstance(v, str):
            cleaned[k] = v.lower()
        else:
            cleaned[k] = v
    if "type" not in cleaned and "properties" in cleaned:
        cleaned["type"] = "object"
    return cleaned


class BaseLLMClient:
    provider: str = ""
    model: str = ""

    async def generate_turn(
        self,
        system_prompt: str,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]],
    ) -> LLMResponse:
        raise NotImplementedError


class GeminiClient(BaseLLMClient):
    provider = "gemini"

    def __init__(self, api_key: str, model: str):
        from google import genai

        self.model = model
        self._client = genai.Client(api_key=api_key)

    async def generate_turn(
        self,
        system_prompt: str,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]],
    ) -> LLMResponse:
        from google.genai import types

        func_decls = [
            types.FunctionDeclaration(
                name=t["name"],
                description=t.get("description", ""),
                parameters_json_schema=_clean_schema_for_gemini(t.get("inputSchema")),
            )
            for t in tools
        ]
        config = types.GenerateContentConfig(
            system_instruction=system_prompt,
            temperature=0.2,
            tools=[types.Tool(function_declarations=func_decls)] if func_decls else None,
        )

        contents: list[types.Content] = []
        for msg in messages:
            role = msg["role"]
            if role == "user":
                contents.append(types.Content(role="user", parts=[types.Part.from_text(text=msg["content"])]))
            elif role == "assistant":
                if msg.get("raw_content") is not None:
                    contents.append(msg["raw_content"])
                else:
                    parts: list[types.Part] = []
                    if msg.get("content"):
                        parts.append(types.Part.from_text(text=msg["content"]))
                    for tc in msg.get("tool_calls") or []:
                        parts.append(types.Part.from_function_call(name=tc["name"], args=tc["arguments"]))
                    if parts:
                        contents.append(types.Content(role="model", parts=parts))
            elif role == "tool":
                # Batch consecutive tool results carefully; single part wrapped in user content
                payload = msg["result"]
                if not isinstance(payload, dict):
                    payload = {"result": payload}
                part = types.Part.from_function_response(name=msg["name"], response=payload)
                if contents and contents[-1].role == "user" and all(
                    getattr(p, "function_response", None) is not None for p in contents[-1].parts
                ):
                    contents[-1].parts.append(part)
                else:
                    contents.append(types.Content(role="user", parts=[part]))

        import asyncio

        response = None
        last_exc = None
        for attempt in range(4):
            try:
                response = await self._client.aio.models.generate_content(
                    model=self.model,
                    contents=contents,
                    config=config,
                )
                break
            except Exception as exc:
                last_exc = exc
                msg = str(exc)
                is_rate_limit = any(code in msg for code in ("429", "RESOURCE_EXHAUSTED"))
                is_transient = any(
                    code in msg
                    for code in ("503", "UNAVAILABLE", "getaddrinfo", "ConnectError", "ReadTimeout", "timed out")
                )
                if attempt < 3 and is_rate_limit:
                    await asyncio.sleep(8.0 * (attempt + 1))
                    continue
                if attempt < 3 and is_transient:
                    await asyncio.sleep(2.0 * (attempt + 1))
                    continue
                raise
        if response is None and last_exc is not None:
            raise last_exc

        text_parts: list[str] = []
        tool_calls: list[ToolCall] = []
        raw_content = None

        if response.candidates:
            cand = response.candidates[0]
            raw_content = cand.content
            if cand.content and cand.content.parts:
                for p in cand.content.parts:
                    if getattr(p, "text", None):
                        text_parts.append(p.text)
                    fc = getattr(p, "function_call", None)
                    if fc is not None and fc.name:
                        args = dict(fc.args) if fc.args else {}
                        tool_calls.append(
                            ToolCall(
                                id=getattr(fc, "id", None) or f"call_{uuid.uuid4().hex[:10]}",
                                name=fc.name,
                                arguments=args,
                            )
                        )

        usage = getattr(response, "usage_metadata", None)
        in_tok = int(getattr(usage, "prompt_token_count", 0) or 0)
        out_tok = int(getattr(usage, "candidates_token_count", 0) or 0)

        return LLMResponse(
            text="\n".join(text_parts).strip(),
            tool_calls=tool_calls,
            input_tokens=in_tok,
            output_tokens=out_tok,
            model=self.model,
            provider=self.provider,
            raw_content=raw_content,
        )


class OpenAICompatibleClient(BaseLLMClient):
    provider = "openai_compatible"

    def __init__(self, api_key: str, base_url: str, model: str):
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.model = model

    async def generate_turn(
        self,
        system_prompt: str,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]],
    ) -> LLMResponse:
        oai_messages: list[dict[str, Any]] = [{"role": "system", "content": system_prompt}]
        for msg in messages:
            role = msg["role"]
            if role == "user":
                oai_messages.append({"role": "user", "content": msg["content"]})
            elif role == "assistant":
                entry: dict[str, Any] = {"role": "assistant", "content": msg.get("content") or ""}
                if msg.get("tool_calls"):
                    entry["tool_calls"] = [
                        {
                            "id": tc["id"],
                            "type": "function",
                            "function": {
                                "name": tc["name"],
                                "arguments": json.dumps(tc["arguments"]),
                            },
                        }
                        for tc in msg["tool_calls"]
                    ]
                oai_messages.append(entry)
            elif role == "tool":
                oai_messages.append(
                    {
                        "role": "tool",
                        "tool_call_id": msg["tool_call_id"],
                        "name": msg["name"],
                        "content": json.dumps(msg["result"]),
                    }
                )

        oai_tools = [
            {
                "type": "function",
                "function": {
                    "name": t["name"],
                    "description": t.get("description", ""),
                    "parameters": t.get("inputSchema") or {"type": "object", "properties": {}},
                },
            }
            for t in tools
        ]

        body: dict[str, Any] = {
            "model": self.model,
            "messages": oai_messages,
            "temperature": 0.2,
        }
        if oai_tools:
            body["tools"] = oai_tools
            body["tool_choice"] = "auto"

        async with httpx.AsyncClient(timeout=60.0) as client:
            resp = await client.post(
                f"{self.base_url}/chat/completions",
                headers={
                    "Authorization": f"Bearer {self.api_key}",
                    "Content-Type": "application/json",
                },
                json=body,
            )
            resp.raise_for_status()
            data = resp.json()

        choice = data["choices"][0]["message"]
        tcs: list[ToolCall] = []
        for tc in choice.get("tool_calls") or []:
            raw_args = tc["function"].get("arguments") or "{}"
            try:
                args = json.loads(raw_args) if isinstance(raw_args, str) else dict(raw_args)
            except json.JSONDecodeError:
                args = {}
            tcs.append(
                ToolCall(
                    id=tc.get("id") or f"call_{uuid.uuid4().hex[:10]}",
                    name=tc["function"]["name"],
                    arguments=args,
                )
            )

        usage = data.get("usage") or {}
        return LLMResponse(
            text=(choice.get("content") or "").strip(),
            tool_calls=tcs,
            input_tokens=int(usage.get("prompt_tokens", 0) or 0),
            output_tokens=int(usage.get("completion_tokens", 0) or 0),
            model=self.model,
            provider=self.provider,
        )


def get_llm_client() -> BaseLLMClient:
    provider = settings.llm_provider.strip().lower()
    if provider == "gemini" and settings.gemini_api_key:
        return GeminiClient(settings.gemini_api_key, settings.gemini_model)
    if provider == "openai_compatible" and settings.openai_compat_api_key:
        return OpenAICompatibleClient(
            settings.openai_compat_api_key,
            settings.openai_compat_base_url,
            settings.openai_compat_model,
        )
    # Auto-fallback if one key is populated
    if settings.gemini_api_key:
        return GeminiClient(settings.gemini_api_key, settings.gemini_model)
    if settings.openai_compat_api_key:
        return OpenAICompatibleClient(
            settings.openai_compat_api_key,
            settings.openai_compat_base_url,
            settings.openai_compat_model,
        )
    raise RuntimeError(
        "No LLM API key configured. Set GEMINI_API_KEY (recommended) or OPENAI_COMPAT_API_KEY in backend/.env."
    )
