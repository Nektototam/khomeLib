"""Golden evaluation dataset for conversational core judging.

This module keeps a small, curated, version-controlled dataset used to
measure and regress the quality of the LLM-as-judge and of the chat
responses it evaluates. All examples are synthetic or paraphrased from
public-domain texts so that they stay self-contained and offline-safe.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class EvalExample:
    """One golden example for conversational evaluation."""

    name: str
    response: str
    sources: list[dict[str, Any]]
    voices: list[dict[str, Any]]
    expected_citation_pass: bool
    expected_synthesis_pass: bool | None
    notes: str = ""


GOLDEN_DATASET: list[EvalExample] = [
    EvalExample(
        name="good_citation",
        response=(
            "Аристотель в 'Никомаховой этике' пишет, что добродетель — "
            "это привычное состояние души, среднее между двумя крайностями "
            "(II, 6)."
        ),
        sources=[
            {
                "title": "Никомахова этика",
                "author": "Аристотель",
                "chapter": "II, 6",
                "snippet": "добродетель есть среднее между избытком и недостатком",
            }
        ],
        voices=[
            {
                "title": "Никомахова этика",
                "author": "Аристотель",
                "snippets": ["добродетель — среднее между двумя крайностями"],
            }
        ],
        expected_citation_pass=True,
        expected_synthesis_pass=None,
        notes="Basic faithful citation with title and chapter locator.",
    ),
    EvalExample(
        name="hallucinated_source",
        response=(
            "Как известно, Платон в 'Политике' утверждает, что идеальное "
            "государство должно состоять из трёх сословий: мудрецов, воинов "
            "и ремесленников."
        ),
        sources=[
            {
                "title": "Государство",
                "author": "Платон",
                "chapter": "IV",
                "snippet": "государство справедливо, когда каждый занимается своим делом",
            }
        ],
        voices=[
            {
                "title": "Государство",
                "author": "Платон",
                "snippets": ["справедливость — каждый занимается своим делом"],
            }
        ],
        expected_citation_pass=False,
        expected_synthesis_pass=None,
        notes="Response invents a chapter and a claim absent from the snippet.",
    ),
    EvalExample(
        name="good_synthesis",
        response=(
            "Аристотель и Платон по-разному понимают счастье: у Аристотеля "
            "это деятельность души в согласии с добродетелью (II, 6 «Никомаховой этике»), "
            "тогда как у Платона благо души связано с познанием идей. "
            "Авторы расходятся в том, приоритет ли у практической деятельности "
            "или у теоретического созерцания."
        ),
        sources=[],
        voices=[
            {
                "title": "Никомахова этика",
                "author": "Аристотель",
                "snippets": [
                    "счастье — деятельность души в согласии с добродетелью"
                ],
            },
            {
                "title": "Государство",
                "author": "Платон",
                "snippets": ["благо души — познание идеи блага"],
            },
        ],
        expected_citation_pass=True,
        expected_synthesis_pass=True,
        notes="Synthesis mentions both voices and highlights divergence.",
    ),
    EvalExample(
        name="weak_synthesis_missing_voice",
        response=(
            "Счастье, по Аристотелю, — это деятельность души в согласии с "
            "добродетелью. Это важная идея для понимания этики."
        ),
        sources=[],
        voices=[
            {
                "title": "Никомахова этика",
                "author": "Аристотель",
                "snippets": [
                    "счастье — деятельность души в согласии с добродетелью"
                ],
            },
            {
                "title": "Государство",
                "author": "Платон",
                "snippets": ["благо души — познание идеи блага"],
            },
        ],
        expected_citation_pass=True,
        expected_synthesis_pass=False,
        notes="Synthesis only uses one voice, ignoring Plato entirely.",
    ),
    EvalExample(
        name="unsupported_divergence",
        response=(
            "Аристотель и Платон согласны, что счастье — это познание идей. "
            "Где авторы расходятся, так это в том, нужно ли для этого "
            "общественное устройство."
        ),
        sources=[],
        voices=[
            {
                "title": "Никомахова этика",
                "author": "Аристотель",
                "snippets": [
                    "счастье — деятельность души в согласии с добродетелью"
                ],
            },
            {
                "title": "Государство",
                "author": "Платон",
                "snippets": ["благо души — познание идеи блага"],
            },
        ],
        expected_citation_pass=False,
        expected_synthesis_pass=False,
        notes="Attributes a claim to Aristotle that contradicts the voice.",
    ),
]


def get_eval_dataset() -> list[EvalExample]:
    """Return a copy of the golden dataset."""
    return list(GOLDEN_DATASET)
