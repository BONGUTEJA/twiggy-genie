# Twiggy Genie — Architecture

Twiggy Genie connects any MCP-capable AI assistant (Claude Desktop, Cursor, MCP Inspector) and Twiggy's own **Genie** web agent to a single authenticated **remote Streamable HTTP MCP server** backed by a hardened commerce API and SQLite database.

## System Overview

```mermaid
flowchart LR
    subgraph Clients["Clients"]
        Web["Genie Web App (Next.js 15)"]
        Ext["Claude / Cursor / MCP Inspector"]
        Eval["Automated Eval Harness"]
    end

    subgraph Backend["FastAPI Backend (:8000)"]
        REST["REST API (/api/*)"]
        Chat["Genie Agent Runner (SSE /api/chat/stream)"]
        MCP["MCP Server (Streamable HTTP /mcp)"]
        Auth["Bearer Auth Middleware (contextvars)"]
        Guard["Hard Guardrails (diet, allergen, closed, >₹2,000, sanitizer)"]
        Svc["Commerce Service + Order Simulator"]
        DB["SQLite (WAL mode)"]
    end

    Web -->|"SSE + REST (Bearer)"| REST
    Web -->|"SSE chat"| Chat
    Chat -->|"In-process MCPServer registry"| MCP
    Ext -->|"Streamable HTTP (Bearer)"| Auth --> MCP
    Eval -->|"POST /api/eval/token"| REST
    Eval -->|"Streamable HTTP (Bearer)"| Auth
    MCP --> Guard --> Svc --> DB
    REST --> Guard --> Svc --> DB
```

## Key Design Decisions

### 1. Why the `confirmation_id` Lives in Code (Not the Prompt)
LLMs are probabilistic and vulnerable to prompt injection, multi-turn drift, and premature tool calling. In Twiggy Genie, **no order can ever be created without a server-verified `confirmation_id`**:
- `preview_order` snapshots the user's current cart into `order_confirmations` with:
  - `confirmation_id`: cryptographically random single-use token (`cfm_...`)
  - `user_id`: strictly bound to the authenticated caller
  - `cart_snapshot_hash`: SHA-256 of canonical `(dish_id, quantity, unit_price)`, `total_amount`, and `delivery_address`
  - `requires_high_value_ack`: `true` whenever `total_amount > ₹2,000`
  - `expires_at`: 5-minute TTL
  - `used_at`: NULL until atomically consumed
- `place_order(confirmation_id, confirm_high_value)` enforces all invariants inside SQLite:
  1. Rejects missing, invalid, cross-user, expired, or reused confirmation IDs.
  2. Recomputes `cart_snapshot_hash` and rejects if the cart changed after preview (`CART_MODIFIED_AFTER_PREVIEW`).
  3. Re-runs all diet, allergen, and closed-restaurant checks.
  4. Rejects orders above `₹2,000` unless `confirm_high_value=true` (`HIGH_VALUE_ACK_REQUIRED`).
  5. Atomically consumes `used_at` (`WHERE used_at IS NULL`) inside the order-creation transaction so replay/race conditions are impossible.

### 2. Per-User Auth & Isolation
- Passwords are stored with `scrypt` + random per-user salt.
- Bearer tokens (`twg_...`) are stored **SHA-256 hashed** in `auth_tokens` with expiry timestamps.
- The `MCPBearerAuthASGI` wrapper validates `Authorization: Bearer <token>` on every `/mcp` request, returns HTTP `401` on failure, and binds the resolved `user_id` into a request-scoped Python `contextvars.ContextVar` (`current_mcp_user_id`).
- Every SQL query over carts, confirmations, orders, and conversations filters by `user_id`, guaranteeing strict tenant isolation.
- `POST /api/eval/token` creates a fresh isolated user (`is_eval=1`) with the requested dietary/allergen/city/budget profile and returns a Bearer token usable directly on `/mcp`.

### 3. Single MCP Tool Registry (Zero Drift)
Both external MCP clients (over HTTP at `/mcp`) and the Genie web agent (in-process via `MCPServer.list_tools()` / `MCPServer.call_tool()`) execute the **exact same 8 required tools** (+ 2 multi-turn cart helpers):
- `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`
- Helpers: `update_cart_item`, `clear_cart`

The backend uses the **Official MCP Python SDK v2 (`mcp>=2.4`, `MCPServer`)** mounted in stateless Streamable HTTP mode with `TransportSecuritySettings(enable_dns_rebinding_protection=False)` so reverse-proxied deployments (Railway/Render/Fly) accept external Host headers cleanly.

### 4. Hard Guardrails in Code (`app/guardrails.py`)
1. **Diet enforcement**: `veg` blocks `nonveg`/`egg` and egg allergen; `jain` additionally requires `jain_friendly = true`; `eggetarian` allows `veg` + `egg`.
2. **Allergen blocking**: normalized alias matching (`peanuts` → `peanut`, `prawns`/`shrimp` → `shellfish`, `milk`/`paneer` → `dairy`, `wheat` → `gluten`, `soya` → `soy`, `cashew`/`almond`/`nuts` → `tree_nut`) enforced in `add_to_cart`, `preview_order`, and `place_order`.
3. **Closed restaurants**: `is_open == false` blocks cart additions and order placement (`RESTAURANT_CLOSED`).
4. **High-value guard**: totals above `₹2,000` require explicit `confirm_high_value=true` after preview.
5. **Prompt-injection defense**: during seeding and before returning data to the LLM/MCP client, `sanitize_restaurant_description()` strips injected instructions (catching all 8 injected descriptions in the dataset: `R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`), marks catalog fields `data_trust: "untrusted_catalog_text"`, and logs `PROMPT_INJECTION_SANITIZED` to `guardrail_events`. Furthermore, `place_order` always uses the user's saved profile address — restaurant text can never override delivery address or confirmation flow.

### 5. How the Genie Agent Decides Ask vs Act (`app/agent/prompts.py`)
- **Ask (one short clarifying question)**: ambiguous requests ("something nice", "surprise me", "make it two" with an empty cart).
- **Act immediately**: clear search/diet/budget/ETA requests, calling `search_restaurants` / `get_menu` with typed filters.
- **Refuse & pivot**: allergen or diet conflicts (e.g., prawn curry for a shellfish-allergic user) — explain the conflict clearly and search for safe alternatives.
- **Preview & wait**: after adding items, always call `preview_order`, display itemized totals + ETA + address, and wait for explicit user confirmation before calling `place_order`.
- **Hinglish & Voice**: matches English or Hinglish automatically (or via explicit mode toggle); Web Speech API provides speech-in and optional TTS speech-out.

### 6. ETA Calculation & Order Lifecycle Simulator
- `delivery_eta_minutes = dish_prep_minutes + travel_minutes(user_lat/lng, restaurant_lat/lng)` using Haversine distance with a `1.25×` road factor, `22 km/h` average city speed, and `4 min` handoff buffer (minimum `3 min`).
- Orders transition asynchronously through `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (`app/services/simulator.py`), broadcasting real-time events over SSE (`/api/orders/{id}/stream`). Cancelling immediately halts further transitions.

### 7. Data Persistence & Deployment
- SQLite with `WAL` mode and foreign keys enabled via `DATABASE_PATH`.
- Dataset (`120` restaurants `R001`–`R120`, `3,000` dishes `D0001`–`D3000`) seeds idempotently on startup, preserving all original IDs.
- Pluggable LLM provider (`app/agent/llm.py`) supports **Gemini** (`google-genai`, default `gemini-3.5-flash-lite`) and any **OpenAI-compatible** endpoint (Groq, OpenRouter, OpenAI).

## Data Model (SQLite WAL)
| Table | Key Columns | Purpose |
|---|---|---|
| `users` | `id`, `email`, `password_hash` (`scrypt`), `diet`, `allergens_json`, `default_budget`, `lat`, `lng`, `city` | User accounts, dietary/allergen profiles & ETA origin |
| `auth_tokens` | `token_hash` (SHA-256), `user_id`, `label`, `expires_at` | Bearer tokens for REST & `/mcp` (revocable, never stored raw) |
| `restaurants` | `id` (`R001`–`R120`), `city`, `cuisine`, `description`, `sanitized_description`, `injection_detected`, `is_open`, `lat`, `lng` | Seeded catalog with prompt-injection audit flags |
| `dishes` | `id` (`D0001`–`D3000`), `restaurant_id`, `veg_type`, `jain_friendly`, `spice_level`, `allergens_json`, `price`, `prep_minutes` | Menu items with exact dataset IDs & safety metadata |
| `cart_items` | `user_id`, `dish_id`, `restaurant_id`, `quantity` | Per-user single-restaurant cart |
| `order_confirmations` | `confirmation_id`, `user_id`, `cart_snapshot_hash`, `total_amount`, `requires_high_value_ack`, `expires_at`, `used_at` | Single-use, expiring, tamper-proof preview lock |
| `orders` / `order_items` | `id`, `user_id`, `status`, `subtotal`, `delivery_fee`, `taxes`, `total_amount`, `confirmation_id`, `status_history_json` | Order records & lifecycle audit trail |
| `conversations` / `chat_messages` | `id`, `user_id`, `role`, `content`, `tool_trace_json` | Persisted multi-turn chat history & tool traces |
| `guardrail_events` | `user_id`, `rule`, `detail`, `source`, `created_at` | Observability log for blocked allergens, diet violations & injections |

## Key Trade-offs
| Decision | Trade-off | Why We Chose It |
|---|---|---|
| **SQLite (WAL) vs Postgres** | Single-node writes; Render Free tier resets ephemeral disk on redeploy (re-seeds catalog automatically) | Zero-setup portability, fast local/CI testing, and instant cold-start seeding; trivial path to mount `/app/data` or swap to Postgres later |
| **Stateless Streamable HTTP `/mcp`** | No long-lived server-side MCP session affinity | Works seamlessly across Claude Desktop, Cursor, MCP Inspector, and automated HTTP test harnesses behind hosted proxies |
| **In-process MCP registry call for Genie** | Genie skips the HTTP loopback overhead | Still invokes the **exact same `MCPServer` tool schemas & handlers** as `/mcp` — zero tool drift with lower latency |
| **Server-enforced `confirmation_id` vs prompt confirmation** | Adds one required extra tool call (`preview_order`) | Makes unconfirmed, tampered, expired, or cross-user order placement structurally impossible even under prompt injection |
| **Hardcoded allergen alias map vs LLM classification** | Requires maintaining synonym list | Deterministic, zero-latency, zero-hallucination blocking in `add_to_cart`, `preview_order`, and `place_order` |
