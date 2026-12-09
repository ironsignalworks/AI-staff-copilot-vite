from collections import Counter

from retrieval import get_sop_catalog, get_sop_files, score_document, search_sop_manuals


def test_late_checkout_search():
    results = search_sop_manuals(
        "VIP late checkout"
    )

    assert results
    assert results[0]["document"] == "late_checkout_policy.md"


def test_lost_and_found_search():
    results = search_sop_manuals(
        "What should I do with a passport?"
    )

    assert results
    assert results[0]["document"] == "lost_and_found.md"


def test_passport_question_finds_instruction_section():
    results = search_sop_manuals("What should I do if I find a passport?")

    assert results[0]["document"] == "lost_and_found.md"
    assert any("passports" in section and "duty manager" in section for section in results[0]["sections"])


def test_score_does_not_match_substrings_inside_words():
    assert score_document("id", "VIP identification", "vip_guest.md", Counter()) == 0


def test_room_upgrade_search():
    results = search_sop_manuals(
        "Can I upgrade a VIP guest?"
    )

    assert results
    assert results[0]["document"] == "room_upgrade_policy.md"


def test_empty_query():
    results = search_sop_manuals("")

    assert results == []


def test_sop_catalog_matches_searchable_manuals():
    catalog = get_sop_catalog()

    assert catalog
    assert {item["document"] for item in catalog} == {path.name for path in get_sop_files()}


def test_paraphrased_queries_retrieve_expected_manuals():
    cases = [
        ("Can someone stay past 3 p.m.?", "late_checkout_policy.md"),
        ("What do I do when a found item is a passport?", "lost_and_found.md"),
        ("Can we offer a complimentary room upgrade?", "room_upgrade_policy.md"),
        ("Can guests bring llamas into the presidential suite?", None),
    ]

    for query, expected_document in cases:
        relevant = [
            result for result in search_sop_manuals(query) if result["score"] >= 6
        ]
        if expected_document is None:
            assert not relevant, query
        else:
            assert relevant, query
            assert relevant[0]["document"] == expected_document