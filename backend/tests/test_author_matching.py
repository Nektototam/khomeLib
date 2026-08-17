from app.services.content_items import _author_query_matches_name


def test_author_query_matches_middle_name_in_the_same_person() -> None:
    assert _author_query_matches_name("глен кук", "Глен Чарльз Кук")
    assert _author_query_matches_name("глен кук", "Глен Кук")
    assert _author_query_matches_name("glen cook", "Glen Charles Cook")
    assert _author_query_matches_name("кук, глен", "Глен Кук")


def test_author_query_keeps_prefix_fragments() -> None:
    assert _author_query_matches_name("стругац", "Аркадий Стругацкий")
    assert _author_query_matches_name("ниц", "Фридрих Ницше")


def test_author_query_does_not_combine_tokens_across_people() -> None:
    assert not _author_query_matches_name("глен кук", "Глен Смит")
    assert not _author_query_matches_name("глен кук", "Джон Кук")
    assert not _author_query_matches_name("глен кук", "Кук")
