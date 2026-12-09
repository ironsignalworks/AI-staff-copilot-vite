import pytest

import graph
from mcp_client import McpGateway, set_gateway
from pii import mask_pii
from pipeline import AssistantServiceUnavailable, run_assistant_pipeline


@pytest.fixture(scope="session", autouse=True)
def mcp_gateway():
    gateway = McpGateway()
    gateway.start()
    set_gateway(gateway)
    yield gateway
    gateway.stop()
    set_gateway(None)


def test_late_checkout_returns_request_id_and_receipt():
    result = run_assistant_pipeline("What is the latest checkout time?")

    assert result.title == "POLICY FOUND"
    assert result.request_id
    assert result.timestamp
    assert result.receipt.request_id == result.request_id
    assert result.receipt.policy_found is True
    assert result.receipt.source == "late_checkout_policy.md"
    assert result.receipt.retrieved_documents
    assert result.receipt.retrieved_documents[0].document == "late_checkout_policy.md"
    assert [step.label for step in result.pipeline] == [
        "PII MASKING",
        "INTENT ROUTER",
        "MCP RETRIEVAL",
        "POLICY CONTEXT",
        "ANSWER GENERATION",
        "GUARDRAILS",
    ]


def test_unknown_policy_returns_grounded_refusal():
    result = run_assistant_pipeline("Can guests bring llamas into the presidential suite?")

    assert result.title == "ESCALATION REQUIRED"
    assert result.source == "none"
    assert result.receipt.policy_found is False
    assert result.receipt.retrieved_documents == []
    assert "duty manager" in result.response.lower()


def test_passport_question_returns_actual_policy():
    result = run_assistant_pipeline("What should I do if I find a passport?")

    assert result.title == "POLICY FOUND"
    assert result.source == "lost_and_found.md"
    assert "secured immediately" in result.response
    assert "duty manager" in result.response


@pytest.mark.parametrize("sections", [[], [""], ["## Heading only"], ["- "], ["* "]])
def test_match_without_usable_policy_requires_escalation(monkeypatch, sections):
    class EmptySectionGateway:
        def search_sop_manuals(self, _query):
            return [{
                "document": "related.md",
                "resource": "sop://related",
                "score": 20,
                "sections": sections,
            }]

    monkeypatch.setattr(graph, "get_gateway", lambda: EmptySectionGateway())
    result = run_assistant_pipeline("What is the policy?")

    assert result.title == "ESCALATION REQUIRED"
    assert result.receipt.policy_found is False
    assert result.source == "none"
    assert "duty manager" in result.response.lower()
    assert result.receipt.retrieved_documents[0].document == "related.md"


def test_mask_pii_redacts_email_and_phone():
    masked, count = mask_pii("Call guest@example.com at 415-555-0199 about late checkout")

    assert "[EMAIL]" in masked
    assert "[PHONE]" in masked
    assert "guest@example.com" not in masked
    assert "415-555-0199" not in masked
    assert count == 2


def test_retrieval_failure_is_not_reported_as_missing_policy(monkeypatch):
    class BrokenGateway:
        def search_sop_manuals(self, _query):
            raise RuntimeError("MCP process unavailable")

    monkeypatch.setattr(graph, "get_gateway", lambda: BrokenGateway())

    with pytest.raises(AssistantServiceUnavailable) as error:
        run_assistant_pipeline("What is the checkout time?")

    assert error.value.request_id


def test_sop_catalog_resources_match_registered_manuals(mcp_gateway):
    catalog = mcp_gateway.get_sop_catalog()
    resources = set(mcp_gateway.list_resource_uris())

    assert catalog
    assert all(item["resource"] in resources for item in catalog)
    assert {item["document"] for item in catalog} == {
        f"{item['resource'].removeprefix('sop://')}.md" for item in catalog
    }
    assert mcp_gateway.read_sop_document(catalog[0]["document"])
