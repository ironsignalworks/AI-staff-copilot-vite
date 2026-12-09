from fastapi.testclient import TestClient

import main
from pipeline import AssistantServiceUnavailable


def test_retrieval_outage_returns_retryable_service_unavailable(monkeypatch):
    def unavailable(_query):
        raise AssistantServiceUnavailable("request-outage-123")

    monkeypatch.setattr(main, "run_assistant_pipeline", unavailable)

    with TestClient(main.app) as client:
        response = client.post("/assistant/query", json={"query": "What is the checkout time?"})

    assert response.status_code == 503
    assert response.headers["Retry-After"] == "5"
    assert response.headers["X-Request-ID"] == "request-outage-123"
    assert response.json()["detail"]["request_id"] == "request-outage-123"


def test_assistant_query_rejects_oversized_input():
    with TestClient(main.app) as client:
        response = client.post("/assistant/query", json={"query": "x" * 2001})

    assert response.status_code == 422
