from contextlib import asynccontextmanager
import logging
import os
from pathlib import Path
import threading

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from mcp_client import McpGateway, get_gateway, peek_gateway, set_gateway
from models import AssistantQueryResponse
from pipeline import AssistantServiceUnavailable, run_assistant_pipeline
from tracing import load_dotenv, tracing_enabled, tracing_mode


REPO_ROOT = Path(__file__).resolve().parents[1]
load_dotenv(REPO_ROOT / ".env")
logger = logging.getLogger(__name__)


class AssistantQueryRequest(BaseModel):
    query: str = Field(min_length=1, max_length=2000, description="Front-desk question")


class SopDocumentResponse(BaseModel):
    document: str
    content: str


class SopCatalogEntry(BaseModel):
    document: str
    title: str
    summary: str
    resource: str


class SopCatalogResponse(BaseModel):
    documents: list[SopCatalogEntry]


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Boot MCP in the background so uvicorn can bind and pass Render health checks."""
    gateway = McpGateway()
    # Publish immediately so callers share one instance; ready stays false until start().
    set_gateway(gateway)

    def _boot_mcp() -> None:
        try:
            gateway.start()
        except Exception:
            set_gateway(None)

    boot = threading.Thread(target=_boot_mcp, name="mcp-boot", daemon=True)
    boot.start()
    try:
        yield
    finally:
        gateway.stop()
        set_gateway(None)


limiter = Limiter(key_func=get_remote_address, storage_uri="memory://")
app = FastAPI(title="AI Staff Copilot API", version="1.0.0", lifespan=lifespan)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

default_origins = [
    "https://ai-staff-copilot.vercel.app",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]
origins = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", ",".join(default_origins)).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
    expose_headers=["X-Request-ID"],
)


@app.get("/health")
def health() -> dict[str, object]:
    # Never call get_gateway() here — starting MCP is slow and must not block
    # Render's liveness probe (that pattern produces deploy-time 502s).
    mcp_status = "starting"
    sop_index_status = "unavailable"

    gateway = peek_gateway()
    if gateway is None:
        mcp_status = "degraded"
    elif not gateway.ready:
        mcp_status = "starting"
    else:
        try:
            if gateway.ping():
                mcp_status = "ok"
                uris = gateway.list_resource_uris()
                sop_index_status = (
                    "ready" if any(uri != "sop://catalog" for uri in uris) else "unavailable"
                )
            else:
                mcp_status = "degraded"
        except Exception:
            mcp_status = "degraded"
            sop_index_status = "unavailable"

    return {
        "status": "ok" if mcp_status == "ok" and sop_index_status == "ready" else "degraded",
        "services": {
            "api": "ok",
            "mcp": mcp_status,
            "sop_index": sop_index_status,
            "tracing": "ready" if tracing_enabled() else "local",
        },
        "tracing": tracing_mode(),
    }


@app.get("/sop/{document_name}", response_model=SopDocumentResponse)
def get_sop_document(document_name: str) -> SopDocumentResponse:
    try:
        content = get_gateway().read_sop_document(document_name)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="SOP document not found.") from None
    except Exception as exc:
        logger.exception("SOP document read failed")
        raise HTTPException(status_code=503, detail="Unable to load the SOP document.") from exc

    return SopDocumentResponse(document=document_name, content=content)


@app.get("/sop", response_model=SopCatalogResponse)
def get_sop_catalog() -> SopCatalogResponse:
    try:
        documents = get_gateway().get_sop_catalog()
    except Exception as exc:
        logger.exception("SOP catalog read failed")
        raise HTTPException(status_code=503, detail="SOP catalog is temporarily unavailable.") from exc
    return SopCatalogResponse(documents=documents)


@app.post("/assistant/query", response_model=AssistantQueryResponse)
@limiter.limit("30/minute")
def assistant_query(
    request: Request,
    payload: AssistantQueryRequest,
    response: Response,
) -> AssistantQueryResponse:
    query = payload.query.strip()
    if not query:
        raise HTTPException(status_code=400, detail="Query cannot be empty.")

    try:
        result = run_assistant_pipeline(query)
    except AssistantServiceUnavailable as exc:
        raise HTTPException(
            status_code=503,
            detail={
                "message": "SOP retrieval is temporarily unavailable. Please retry or follow hotel escalation procedures.",
                "request_id": exc.request_id,
            },
            headers={"Retry-After": "5", "X-Request-ID": exc.request_id},
        ) from None
    response.headers["X-Request-ID"] = result.request_id
    return result
