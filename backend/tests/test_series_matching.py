from app.services.content_items import _series_query_matches_name


def test_series_query_ignores_bracket_annotations() -> None:
    assert _series_query_matches_name("черный отряд", "Черный отряд [Кук]")
    assert _series_query_matches_name("черный отряд [кук]", "Черный отряд")
    assert _series_query_matches_name("чёрный отряд", "Черный отряд")


def test_series_query_matches_token_prefixes() -> None:
    assert _series_query_matches_name("black company", "The Black Company")
    assert _series_query_matches_name("полуд", "Мир Полудня")
    assert _series_query_matches_name("гаррет", "Приключения Гаррета")


def test_series_query_does_not_cross_unrelated_cycles() -> None:
    assert not _series_query_matches_name("черный отряд", "Приключения Гаррета")
    assert not _series_query_matches_name("черный отряд", "The Black Company")


def test_canonical_series_keys_merge_short_and_annotated_labels() -> None:
    from app.services.content_items import _canonical_series_keys

    mapping = _canonical_series_keys(
        [
            "Черный отряд [Кук]",
            "Черный отряд",
            "Гаррет",
            "Приключения Гаррета",
        ]
    )
    assert mapping["Черный отряд [Кук]"] == mapping["Черный отряд"]
    assert mapping["Гаррет"] == mapping["Приключения Гаррета"]
    assert mapping["Черный отряд"] != mapping["Приключения Гаррета"]
