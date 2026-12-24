"""FastAPI application entrypoint mounting REST API + remote MCP server at /mcp."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.mcp_server import create_mcp_asgi_app, mcp
from app.routes import auth, chat, commerce
from app.seed import seed_database
from app.services.simulator import broker


@asynccontextmanager
async def lifespan(app: FastAPI):
    seed_database(force=False)
    async with mcp.session_manager.run():
        yield
    await broker.shutdown()


app = FastAPI(
    title="Twiggy Genie API & MCP Server",
    version="1.0.0",
    description="Twiggy Commerce API, authenticated Streamable HTTP MCP server (/mcp), and Genie web agent.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Mcp-Session-Id"],
)

app.include_router(auth.router)
app.include_router(commerce.router)
app.include_router(chat.router)

# Mount remote Streamable HTTP MCP server with per-user Bearer token auth
mcp_asgi = create_mcp_asgi_app()
app.mount("/mcp", mcp_asgi)


@app.middleware("http")
async def strip_mcp_trailing_slash_redirect(request, call_next):
    # Prevent Starlette's 307 redirect when clients POST directly to `/mcp` (no trailing slash)
    if request.url.path == "/mcp":
        scope = request.scope
        scope["path"] = "/mcp/"
        scope["raw_path"] = b"/mcp/"
    return await call_next(request)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "twiggy-genie",
        "mcp_endpoint": "/mcp",
        "llm_provider": settings.llm_provider,
        "llm_configured": bool(settings.gemini_api_key or settings.openai_compat_api_key),
    }
