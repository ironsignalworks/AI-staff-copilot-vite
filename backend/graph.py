from __future__ import annotations

import logging
from typing import Any, Literal, TypedDict

from langgraph.graph import END, START, StateGraph

from mcp_client import get_gateway
from models import PipelineStep, RetrievedDocument
from tracing import langgraph_config


MIN_RELEVANCE_SCORE = 6
ESCALATION_GUIDANCE = (
    "No usable answer was found in the hotel SOPs. "
    "Please consult the duty manager and follow your hotel's escalation procedures."
)
logger = logging.getLogger(__name__)


class SopRetrievalUnavailable(RuntimeError):
    """Raised when the SOP retrieval service cannot answer a query."""


class GraphState(TypedDict):
    masked_query: str
    intent: str
    matches: list[dict[str, Any]]
    title: str
    answer: str
    source: str
    context_doc: str
    context_sections: list[str]
    policy_found: bool
    retrieved_documents: list[dict[str, Any]]
    pipeline: list[dict[str, str]]


def _step(label: str, detail: str, status: str = "ok") -> dict[str, str]:
    return {"label": label, "detail": detail, "status": status}


def intent_router(state: GraphState) -> dict[str, Any]:
    intent: Literal["policy_question", "empty"] = (
        "policy_question" if state["masked_query"].strip() else "empty"
    )
    pipeline = list(state["pipeline"])
    pipeline.append(
        _step(
            "INTENT ROUTER",
            "Policy question detected" if intent == "policy_question" else "Empty query rejected",
            "ok" if intent == "policy_question" else "warn",
        )
    )
    return {"intent": intent, "pipeline": pipeline}


def retrieve(state: GraphState) -> dict[str, Any]:
    pipeline = list(state["pipeline"])
    try:
        matches = get_gateway().search_sop_manuals(state["masked_query"])
        matches = [item for item in matches if int(item.get("score", 0)) >= MIN_RELEVANCE_SCORE]
    except Exception as exc:
        logger.exception("SOP retrieval failed")
        raise SopRetrievalUnavailable("SOP retrieval is unavailable.") from exc
    pipeline.append(
        _step(
            "MCP RETRIEVAL",
            f"{len(matches)} document(s) found",
            "ok" if matches else "warn",
        )
    )
    return {"matches": matches, "pipeline": pipeline}


def validate(state: GraphState) -> dict[str, Any]:
    pipeline = list(state["pipeline"])
    matches = state.get("matches") or []
    retrieved = [
        RetrievedDocument(
            document=str(item.get("document", "unknown")),
            resource=str(item.get("resource", "")),
            score=int(item.get("score", 0)),
        ).model_dump()
        for item in matches
    ]

    top = matches[0] if matches and state.get("intent") == "policy_question" else None
    raw_sections = top.get("sections", []) if top else []
    sections = [section for section in raw_sections if isinstance(section, str)]
    answer = _extract_grounded_answer(sections)

    if not top or not answer:
        pipeline.extend(
            [
                _step("POLICY CONTEXT", "No usable SOP answer found", "warn"),
                _step("ANSWER GENERATION", "Escalation guidance provided", "warn"),
                _step("GUARDRAILS", "Missing policy answer rejected; no invented policy"),
            ]
        )
        return {
            "title": "ESCALATION REQUIRED",
            "answer": ESCALATION_GUIDANCE,
            "source": "none",
            "context_doc": "No matching SOP",
            "context_sections": [],
            "policy_found": False,
            "retrieved_documents": retrieved,
            "pipeline": pipeline,
        }

    source = str(top.get("document", "unknown"))
    pipeline.extend(
        [
            _step(
                "POLICY CONTEXT",
                f"{len(sections)} relevant section(s) extracted from {source}",
            ),
            _step("ANSWER GENERATION", "Grounded response drafted from retrieved SOP text"),
            _step("GUARDRAILS", "Source document present; output schema valid"),
        ]
    )
    return {
        "title": "POLICY FOUND",
        "answer": answer,
        "source": source,
        "context_doc": source,
        "context_sections": sections,
        "policy_found": True,
        "retrieved_documents": retrieved,
        "pipeline": pipeline,
    }


def _extract_grounded_answer(sections: list[str]) -> str:
    cleaned_lines: list[str] = []
    for section in sections:
        for raw_line in section.splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#"):
                continue
            if line.startswith(("-", "*", "+")):
                line = line.lstrip("-*+").strip()
            if line:
                cleaned_lines.append(line)

    if not cleaned_lines:
        return ""

    unique_lines: list[str] = []
    seen: set[str] = set()
    for line in cleaned_lines:
        lowered = line.lower()
        if lowered in seen:
            continue
        seen.add(lowered)
        unique_lines.append(line)
    return " ".join(unique_lines[:3])


def _route_after_intent(state: GraphState) -> Literal["retrieve", "validate"]:
    if state.get("intent") == "policy_question":
        return "retrieve"
    return "validate"


def build_assistant_graph():
    graph = StateGraph(GraphState)
    graph.add_node("intent_router", intent_router)
    graph.add_node("retrieve", retrieve)
    graph.add_node("validate", validate)
    graph.add_edge(START, "intent_router")
    graph.add_conditional_edges("intent_router", _route_after_intent)
    graph.add_edge("retrieve", "validate")
    graph.add_edge("validate", END)
    return graph.compile()


assistant_graph = build_assistant_graph()


def run_langgraph(masked_query: str, pipeline: list[PipelineStep]) -> GraphState:
    initial: GraphState = {
        "masked_query": masked_query,
        "intent": "",
        "matches": [],
        "title": "",
        "answer": "",
        "source": "",
        "context_doc": "",
        "context_sections": [],
        "policy_found": False,
        "retrieved_documents": [],
        "pipeline": [step.model_dump() for step in pipeline],
    }
    # Native LangSmith tracer must be passed explicitly on invoke.
    config = langgraph_config()
    return assistant_graph.invoke(initial, config=config)
