# AI Staff Copilot

Front-desk copilot that answers hotel policy questions from approved SOP manuals. Retrieval is isolated behind [MCP](https://modelcontextprotocol.io/), so the agent reasons over policy context instead of inventing it.

**Live demo:** [https://ai-staff-copilot.vercel.app/](https://ai-staff-copilot.vercel.app/)

[View Architecture Documentation](./docs/adr/ARCHITECTURE.md)

## Features

- Grounded answers from Markdown SOP manuals, with source citations
- Escalation guidance when no usable policy answer is found (no invented rules)
- PII masking for emails and phone numbers before the graph runs
- Per-request pipeline receipt (request ID, timestamp, retrieved documents, tracing mode)
- Operations UI: copilot, SOP browser, and system monitor
- Opt-in LangSmith tracing; local receipts still appear without credentials

## Screenshots

### Copilot

![Front-desk query screen with system health](./docs/screenshots/copilot.png)

### Grounded answer

![Policy answer with SOP context and request receipt](./docs/screenshots/copilot-answer.png)

### Escalation required

![Escalation guidance when no SOP covers llamas in the presidential suite](./docs/screenshots/policy-not-found.png)

### SOP Manual

![SOP browser with lost and found policy open](./docs/screenshots/sop-manual.png)

### System Monitor

![Per-request pipeline execution](./docs/screenshots/system-monitor.png)

## Stack

| Layer | Technology |
| --- | --- |
| Frontend | React, TypeScript, Vite |
| API | FastAPI |
| Orchestration | LangGraph |
| Retrieval | MCP server (`stdio`) + keyword search |
| Validation | Pydantic response models |
| Tests | pytest, Vitest |

## Requirements

- **Backend / MCP:** Python 3.11+ (FastAPI, LangGraph, MCP server)
- **Frontend:** Node.js 20+ and npm (Vite + React UI only)

The API itself does not use Node.js. Skip the Node install if you only run `uvicorn`.

## Local development

Start the API and the Vite app in separate terminals. The backend launches the MCP server over stdio on startup.

### 1. Backend

```bash
cd backend
python -m venv .venv
```

Windows:

```powershell
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000
```

macOS / Linux:

```bash
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000
```

Optional standalone MCP process (the API already starts this for you):

```bash
cd mcp_server
python server.py
```

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

Vite proxies `/health`, `/assistant`, and `/sop` to `http://127.0.0.1:8000` in development.

### 3. Environment

From the repository root:

```bash
cp .env.example .env
```

PowerShell:

```powershell
Copy-Item .env.example .env
```

Also copy `frontend/.env.example` to `frontend/.env` when you need to override Vite defaults.

Never commit `.env` files or production credentials.

Assistant queries are limited to 2,000 characters and 30 requests per minute per client IP. The current rate limiter is process-local; production deployments with multiple API instances should enforce limits at a shared or edge layer. The API does not yet authenticate users; use an organization-managed OIDC/SSO provider before using it with real staff or guest information.

| Variable | Purpose |
| --- | --- |
| `VITE_API_URL` | Backend origin for the frontend (dev default: Vite proxy) |
| `VITE_SITE_URL` | Public origin for Open Graph / canonical URLs (production: `https://ai-staff-copilot.vercel.app`) |
| `API_URL` | Backend origin used by local tooling |
| `CORS_ORIGINS` | Comma-separated browser origins allowed by the API (Render configures the production frontend origin) |
| `LANGSMITH_TRACING` / `LANGCHAIN_TRACING_V2` | Enable LangSmith when `true` |
| `LANGSMITH_API_KEY` / `LANGCHAIN_API_KEY` | LangSmith API key |
| `LANGSMITH_PROJECT` / `LANGCHAIN_PROJECT` | Trace project name (default `ai-staff-copilot`) |
| `OPENAI_API_KEY` | Reserved; answers are currently extracted from SOP text, not an LLM |
| `MCP_SERVER_URL` | Reserved; the live path uses stdio, not HTTP |

## API

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | API, MCP, SOP index, and tracing status |
| `GET` | `/sop/{document_name}` | Full SOP document via MCP resource |
| `POST` | `/assistant/query` | Policy question → grounded answer + receipt |

```json
POST /assistant/query
{ "query": "What is the latest checkout time?" }
```

Successful responses include `X-Request-ID` and a structured body: answer text, source document, SOP sections, pipeline steps, and an answer receipt.

If retrieval yields no usable answer, the assistant returns `ESCALATION REQUIRED`, marks `policy_found` false, and advises consulting the duty manager and following the hotel's escalation procedures. This is application fallback guidance, not a quoted hotel SOP. Retrieval outages remain a separate HTTP 503 error.

## Testing

From the repository root:

```bash
pytest -v
```

Frontend:

```bash
cd frontend
npm test
```

Covered today: MCP search and ranking, PII masking, request IDs and receipts, grounded refusals, and frontend query/receipt behavior.

## Project structure

```text
backend/                 FastAPI app, LangGraph graph, MCP client
mcp_server/              MCP resources + search_sop_manuals
mcp_server/sop_manuals/  Markdown hotel policies
frontend/                Operations UI
docs/adr/ARCHITECTURE.md System design
docs/adr/                Architecture decision records
docs/screenshots/        README UI captures
```

## License

MIT. See [`LICENSE`](LICENSE).
