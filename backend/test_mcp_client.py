from types import SimpleNamespace

import pytest

from mcp_client import _parse_search_payload


def test_search_payload_preserves_a_valid_empty_result():
    result = SimpleNamespace(isError=False, structuredContent=[], content=[])

    assert _parse_search_payload(result) == []


def test_search_payload_does_not_convert_tool_errors_to_no_match():
    result = SimpleNamespace(
        isError=True,
        structuredContent=None,
        content=[SimpleNamespace(text="Search failed")],
    )

    with pytest.raises(RuntimeError, match="MCP search tool reported an error"):
        _parse_search_payload(result)


def test_search_payload_rejects_malformed_response():
    result = SimpleNamespace(
        isError=False,
        structuredContent=None,
        content=[SimpleNamespace(text="not JSON")],
    )

    with pytest.raises(ValueError, match="invalid response"):
        _parse_search_payload(result)
