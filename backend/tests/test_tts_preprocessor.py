from __future__ import annotations

import zipfile
from pathlib import Path

from sqlalchemy.orm import Session

from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.models.storage_root import StorageRoot
from app.services import auth as auth_service
from app.services.tts.preprocessor import (
    MAX_SINGLE_SENTENCE_UTF8_BYTES,
    MAX_TTS_CHUNK_UTF8_BYTES,
    ChapterContent,
    ParagraphBlock,
    clean_text_for_speech,
    extract_book_chapters,
    locate_in_chapters,
    normalize_tts_language,
    split_text_into_chunks,
)


def test_clean_text_for_speech_strips_noise() -> None:
    raw = (
        "Текст с примечанием[12] и ссылкой https://example.com/book "
        "и www.test.ru *** продолжение [†] — конец."
    )
    cleaned = clean_text_for_speech(raw)
    assert "https://" not in cleaned
    assert "www.test.ru" not in cleaned
    assert "[12]" not in cleaned
    assert "[†]" not in cleaned
    assert "***" not in cleaned
    assert "Текст с примечанием" in cleaned
    assert "продолжение" in cleaned

    assert clean_text_for_speech("- 42 -") == ""
    assert clean_text_for_speech("Стр. 18") == ""
    assert clean_text_for_speech("Page 5") == ""
    assert clean_text_for_speech("***") == ""


def test_split_text_into_chunks_respects_utf8_byte_limit_on_cyrillic() -> None:
    sentence = "Это длинное предложение на русском языке для проверки разбиения по байтам UTF-8. "
    # Cyrillic takes 2 bytes per char; 120 repetitions is > 19,000 bytes.
    long_text = sentence * 120
    chunks = split_text_into_chunks(long_text, max_bytes=MAX_TTS_CHUNK_UTF8_BYTES)

    assert len(chunks) >= 4
    for chunk in chunks:
        assert chunk.strip()
        assert len(chunk.encode("utf-8")) <= MAX_TTS_CHUNK_UTF8_BYTES


def test_split_text_into_chunks_handles_oversized_single_word() -> None:
    giant_word = "а" * 6000
    chunks = split_text_into_chunks(giant_word, max_bytes=4500)
    assert len(chunks) >= 3
    for chunk in chunks:
        assert len(chunk.encode("utf-8")) <= 4500


def test_split_text_into_chunks_keeps_oversized_sentence_parts_separate() -> None:
    long_sentence = (
        "Когда он наконец добрался до вершины старого холма над рекой, "
        "вечерний туман уже начал медленно подниматься над влажными лугами, "
        "скрывая далекие огни деревни и узкую проселочную дорогу, "
        "по которой они шли с самого рассвета, — и только резкий холодный ветер, "
        "приносящий запах дыма и мокрой хвои из глубины соседнего леса, "
        "напоминал о том, что ночь будет долгой и тревожной, "
        "а впереди им предстоит пройти еще немало трудных верст через темные овраги, "
        "заброшенные переправы и густые заросли, где легко сбиться с верного пути, "
        "если потерять осторожность и забыть о старой карте, спрятанной во внутреннем кармане"
    )
    assert len(long_sentence.encode("utf-8")) > MAX_SINGLE_SENTENCE_UTF8_BYTES
    chunks = split_text_into_chunks(long_sentence, max_bytes=MAX_TTS_CHUNK_UTF8_BYTES)

    assert len(chunks) >= 2
    for chunk in chunks:
        assert chunk.strip()
        assert len(chunk.encode("utf-8")) <= MAX_SINGLE_SENTENCE_UTF8_BYTES


def test_normalize_tts_language_detection() -> None:
    assert normalize_tts_language("ru") == "ru-RU"
    assert normalize_tts_language("en-GB") == "en-US"
    assert normalize_tts_language("es") == "es-ES"
    assert normalize_tts_language("deu") == "de-DE"
    assert normalize_tts_language(None, "Привет, мир!") == "ru-RU"
    assert normalize_tts_language(None, "Hello world!") == "en-US"


def test_extract_book_chapters_from_fb2_preserves_sections_and_headings(
    db_session: Session,
    tmp_path: Path,
) -> None:
    user, _ = auth_service.register_user(db_session, "fb2-tts-user", "password123")
    root = StorageRoot(name="FB2 Root", source_type="nas", root_path=str(tmp_path))
    db_session.add(root)
    db_session.flush()

    fb2_path = tmp_path / "sample.fb2"
    fb2_path.write_text(
        """<?xml version="1.0" encoding="utf-8"?>
<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0">
  <description>
    <title-info>
      <book-title>Тестовая книга</book-title>
      <lang>ru</lang>
    </title-info>
  </description>
  <body>
    <section>
      <title><p>Глава 1</p></title>
      <p>Первый абзац первой главы.</p>
      <p>Второй абзац первой главы[1].</p>
    </section>
    <section>
      <title><p>Глава 2</p></title>
      <p>Первый абзац второй главы.</p>
    </section>
  </body>
  <body name="notes">
    <section>
      <title><p>Примечания</p></title>
      <p>Это примечание не должно озвучиваться.</p>
    </section>
  </body>
</FictionBook>
""",
        encoding="utf-8",
    )

    item = ContentItem(
        storage_root_id=root.id,
        content_type="book",
        title="Тестовая книга",
        language="ru",
        has_text=True,
        ingest_status="indexed",
    )
    db_session.add(item)
    db_session.flush()
    db_session.add(
        ContentFile(
            content_item_id=item.id,
            storage_root_id=root.id,
            relative_path="sample.fb2",
            absolute_path_cache=str(fb2_path),
            file_name="sample.fb2",
            extension=".fb2",
            media_format="fb2",
            mime_type="application/x-fictionbook+xml",
            is_primary=True,
            is_available=True,
            extract_status="indexed",
        )
    )
    db_session.commit()

    result = extract_book_chapters(db_session, user=user, content_item=item)
    assert result.language == "ru-RU"
    assert len(result.chapters) == 2
    assert result.chapters[0].title == "Глава 1"
    assert result.chapters[0].paragraphs[0].is_heading is True
    assert result.chapters[0].paragraphs[1].is_heading is False
    assert "[1]" not in result.chapters[0].paragraphs[2].text
    assert result.chapters[1].title == "Глава 2"


def test_extract_book_chapters_from_epub_uses_opf_spine_order(
    db_session: Session,
    tmp_path: Path,
) -> None:
    user, _ = auth_service.register_user(db_session, "epub-tts-user", "password123")
    root = StorageRoot(name="EPUB Root", source_type="nas", root_path=str(tmp_path))
    db_session.add(root)
    db_session.flush()

    epub_path = tmp_path / "book.epub"
    with zipfile.ZipFile(epub_path, "w") as archive:
        archive.writestr(
            "META-INF/container.xml",
            """<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>""",
        )
        archive.writestr(
            "OEBPS/content.opf",
            """<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Sample EPUB</dc:title>
    <dc:language>en</dc:language>
  </metadata>
  <manifest>
    <item id="c2" href="ch2.xhtml" media-type="application/xhtml+xml"/>
    <item id="c1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="c1"/>
    <itemref idref="c2"/>
  </spine>
</package>""",
        )
        archive.writestr(
            "OEBPS/ch1.xhtml",
            "<html><body><h1>First Chapter</h1><p>Opening paragraph.</p></body></html>",
        )
        archive.writestr(
            "OEBPS/ch2.xhtml",
            "<html><body><h1>Second Chapter</h1><p>Closing paragraph.</p></body></html>",
        )

    item = ContentItem(
        storage_root_id=root.id,
        content_type="book",
        title="Sample EPUB",
        language="en",
        has_text=True,
        ingest_status="indexed",
    )
    db_session.add(item)
    db_session.flush()
    db_session.add(
        ContentFile(
            content_item_id=item.id,
            storage_root_id=root.id,
            relative_path="book.epub",
            absolute_path_cache=str(epub_path),
            file_name="book.epub",
            extension=".epub",
            media_format="epub",
            mime_type="application/epub+zip",
            is_primary=True,
            is_available=True,
            extract_status="indexed",
        )
    )
    db_session.commit()

    result = extract_book_chapters(db_session, user=user, content_item=item)
    assert result.language == "en-US"
    assert [c.title for c in result.chapters] == ["First Chapter", "Second Chapter"]
    assert result.chapters[0].paragraphs[0].is_heading is True
    assert result.chapters[0].paragraphs[1].text == "Opening paragraph."


def test_locate_in_chapters_excerpt_toc_and_fraction_strategies() -> None:
    chapters = [
        ChapterContent(
            chapter_idx=0,
            title="Глава 1. Начало",
            paragraphs=[
                ParagraphBlock(0, "Глава 1. Начало", True),
                ParagraphBlock(1, "Повторяющаяся фраза в самом начале первой главы.", False),
            ],
        ),
        ChapterContent(
            chapter_idx=1,
            title="Глава 2. Продолжение",
            paragraphs=[
                ParagraphBlock(0, "Глава 2. Продолжение", True),
                ParagraphBlock(1, "Здесь начинается совсем другая история про сталкера.", False),
                ParagraphBlock(2, "Повторяющаяся фраза в самом начале первой главы.", False),
            ],
        ),
    ]

    # Unique excerpt match
    loc_excerpt = locate_in_chapters(chapters, excerpt="совсем другая история про сталкера")
    assert loc_excerpt.match_strategy == "excerpt"
    assert loc_excerpt.chapter_idx == 1
    assert loc_excerpt.paragraph_idx == 1

    # Repeated excerpt disambiguated by fraction / toc_label
    loc_disambig = locate_in_chapters(
        chapters,
        excerpt="Повторяющаяся фраза в самом начале первой главы",
        toc_label="Глава 2",
        fraction=0.85,
    )
    assert loc_disambig.match_strategy == "excerpt"
    assert loc_disambig.chapter_idx == 1
    assert loc_disambig.paragraph_idx == 2

    # TOC fallback
    loc_toc = locate_in_chapters(chapters, toc_label="Глава 2. Продолжение", fraction=0.6)
    assert loc_toc.match_strategy == "toc_label"
    assert loc_toc.chapter_idx == 1

    # Fraction fallback
    loc_frac = locate_in_chapters(chapters, fraction=0.8)
    assert loc_frac.match_strategy == "fraction"
    assert loc_frac.chapter_idx == 1
    assert loc_frac.paragraph_idx >= 1

    # Default when nothing provided
    loc_default = locate_in_chapters(chapters)
    assert loc_default.match_strategy == "default"
    assert loc_default.chapter_idx == 0
    assert loc_default.paragraph_idx == 0
