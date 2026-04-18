from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable

from graphify.analyze import god_nodes, surprising_connections
from graphify.build import build_from_json
from graphify.cluster import cluster
from graphify.export import to_html
from graphify.extract import collect_files, extract
from graphify.report import generate
from networkx.readwrite import json_graph

REPO_ROOT = Path(__file__).resolve().parents[2]
SEMANTIC_DIR = Path(__file__).resolve().parent / "semantic"
OUTPUT_ROOT = REPO_ROOT / "graphify-out" / "components"
DOCS_API = "docs/api.md"
DOCS_ARCHITECTURE = "docs/architecture.md"
CODE_SUFFIXES = {
    ".py",
    ".ts",
    ".tsx",
    ".js",
    ".jsx",
    ".mjs",
}


@dataclass(frozen=True)
class ComponentSpec:
    name: str
    description: str
    code_patterns: tuple[str, ...]
    document_paths: tuple[str, ...]
    semantic_fragment: str


COMPONENTS: tuple[ComponentSpec, ...] = (
    ComponentSpec(
        name="backend-platform",
        description=(
            "Backend API, models, runtime, storage, "
            "and hardening policies."
        ),
        code_patterns=(
            "backend/app/api/**",
            "backend/app/core/**",
            "backend/app/models/**",
            "backend/app/schemas/**",
            "backend/app/main.py",
            "backend/app/db.py",
            "backend/app/db_admin.py",
            "backend/app/services/content_items.py",
            "backend/app/services/content_files.py",
            "backend/app/services/storage_roots.py",
            "backend/app/services/opds.py",
            "backend/app/services/users.py",
            "backend/tests/test_health.py",
            "backend/tests/test_db_*.py",
            "backend/tests/test_logging_config.py",
            "backend/tests/test_opds_api.py",
            "backend/tests/test_storage_roots_api.py",
            "backend/tests/test_versioning.py",
        ),
        document_paths=(
            DOCS_API,
            DOCS_ARCHITECTURE,
            "docs/database.md",
            "docs/versioning.md",
            "docs/adr/0001-initial-technical-stack.md",
            "docs/adr/0002-storage-model.md",
            "docs/adr/0003-lazy-full-text-storage.md",
            "docs/adr/0004-platform-baseline-and-versioning.md",
            "specs/010-versioning-policy",
            "specs/015-backend-baseline-api-hardening",
            "specs/016-backend-service-decomposition",
            "specs/017-backend-runtime-hardening",
        ),
        semantic_fragment="backend-platform.json",
    ),
    ComponentSpec(
        name="frontend-app",
        description=(
            "Next.js application surfaces, catalog UX, "
            "and browser reader UI."
        ),
        code_patterns=(
            "frontend/app/**",
            "frontend/components/**",
            "frontend/lib/**",
            "frontend/tests/**",
        ),
        document_paths=(
            "docs/design-direction-and-homepage.md",
            "docs/frontend-ui-baseline.md",
            "docs/catalog-search-workspace.md",
            "docs/mvp.md",
            "specs/002-catalog-frontend-mvp",
            "specs/003-reader-mvp",
        ),
        semantic_fragment="frontend-app.json",
    ),
    ComponentSpec(
        name="ingestion-worker",
        description=(
            "Storage discovery, ingestion, queueing, "
            "scan lifecycle, and worker execution."
        ),
        code_patterns=(
            "backend/app/worker.py",
            "backend/app/api/routes/admin.py",
            "backend/app/models/scan_job.py",
            "backend/app/models/ingest_event.py",
            "backend/app/models/storage_root.py",
            "backend/app/models/content_file.py",
            "backend/app/models/content_item.py",
            "backend/app/models/content_text.py",
            "backend/app/services/admin.py",
            "backend/app/services/ingestion.py",
            "backend/app/services/ingestion/**",
            "backend/app/services/scan_jobs/**",
            "backend/app/services/scan_queue.py",
            "backend/app/services/scan_worker.py",
            "backend/tests/test_admin_api.py",
            "backend/tests/test_ingestion_*.py",
            "backend/tests/test_queue_clients.py",
            "backend/tests/test_scan_worker.py",
            "backend/tests/test_worker_cli.py",
        ),
        document_paths=(
            "docs/ingestion.md",
            "specs/001-admin-ingestion-mvp",
            "specs/004-flibusta-zip-ingestion",
            "specs/005-async-scan-worker",
            "specs/009-scan-job-controls",
        ),
        semantic_fragment="ingestion-worker.json",
    ),
    ComponentSpec(
        name="auth-personalization",
        description=(
            "Identity, sessions, user management, "
            "and personalized account context."
        ),
        code_patterns=(
            "backend/app/api/routes/auth.py",
            "backend/app/api/routes/me.py",
            "backend/app/core/auth.py",
            "backend/app/models/user_*.py",
            "backend/app/services/auth.py",
            "backend/app/services/users.py",
            "backend/app/services/personalization.py",
            "frontend/app/login/**",
            "frontend/app/register/**",
            "frontend/app/me/**",
            "frontend/components/auth/**",
            "frontend/tests/unit/*auth*",
            "frontend/tests/unit/personalization-api.spec.ts",
            "backend/tests/test_auth*.py",
            "backend/tests/test_admin_users_api.py",
            "backend/tests/test_personalization_api.py",
        ),
        document_paths=(
            DOCS_API,
            "specs/011-auth-personalization",
            "specs/012-personal-library-search",
            "specs/013-reader-continuity",
        ),
        semantic_fragment="auth-personalization.json",
    ),
    ComponentSpec(
        name="reader-library",
        description=(
            "Reader APIs, personal copies, library search, "
            "continuity, and exports."
        ),
        code_patterns=(
            "backend/app/api/routes/content_items.py",
            "backend/app/services/content_items.py",
            "backend/app/services/content_exports.py",
            "backend/app/services/personal_*.py",
            "backend/app/services/reader.py",
            "backend/app/services/reader_formats.py",
            "backend/app/models/content_file_export.py",
            "backend/app/models/user_content_artifact.py",
            "backend/app/models/user_reader_state.py",
            "frontend/app/items/**",
            "frontend/components/reader/**",
            "frontend/components/personal/**",
            "backend/tests/test_reader_api.py",
            "backend/tests/test_personal_library_search_api.py",
            "backend/tests/test_download_exports_api.py",
        ),
        document_paths=(
            "docs/catalog-search-workspace.md",
            "specs/003-reader-mvp",
            "specs/008-reader-chunked-api",
            "specs/012-personal-library-search",
            "specs/013-reader-continuity",
            "specs/014-reader-export-conversion",
        ),
        semantic_fragment="reader-library.json",
    ),
    ComponentSpec(
        name="semantic-ai",
        description=(
            "Embeddings, semantic retrieval, vector search, "
            "and AI chat."
        ),
        code_patterns=(
            "backend/app/api/routes/ai.py",
            "backend/app/api/routes/search.py",
            "backend/app/services/ai.py",
            "backend/app/services/semantic.py",
            "backend/app/services/scan_worker.py",
            "backend/tests/test_ai_api.py",
            "backend/tests/test_semantic*.py",
            "backend/tests/test_pgvector_integration.py",
        ),
        document_paths=(
            DOCS_API,
            DOCS_ARCHITECTURE,
            "specs/006-semantic-layer-mvp",
            "specs/007-pgvector-native-column",
            "specs/007-quality-improvements",
        ),
        semantic_fragment="semantic-ai.json",
    ),
)
COMPONENT_MAP = {component.name: component for component in COMPONENTS}


def has_glob(pattern: str) -> bool:
    return any(char in pattern for char in "*?[")


def iter_matches(pattern: str) -> Iterable[Path]:
    if has_glob(pattern):
        yield from REPO_ROOT.glob(pattern)
        return

    candidate = REPO_ROOT / pattern
    if candidate.exists():
        yield candidate


def is_code_file(path: Path) -> bool:
    return path.is_file() and path.suffix in CODE_SUFFIXES


def collect_code_files(patterns: Iterable[str]) -> list[Path]:
    found: dict[Path, None] = {}
    for pattern in patterns:
        for match in iter_matches(pattern):
            if match.is_dir():
                for file_path in collect_files(match):
                    found[file_path.resolve()] = None
            elif is_code_file(match):
                found[match.resolve()] = None
    return sorted(found)


def collect_document_files(paths: Iterable[str]) -> list[Path]:
    found: dict[Path, None] = {}
    for path_spec in paths:
        for match in iter_matches(path_spec):
            if match.is_dir():
                for file_path in sorted(match.rglob("*.md")):
                    found[file_path.resolve()] = None
            elif match.is_file():
                found[match.resolve()] = None
    return sorted(found)


def count_words(paths: Iterable[Path]) -> int:
    total = 0
    for path in paths:
        try:
            text = path.read_text(encoding="utf-8", errors="ignore")
            total += len(text.split())
        except OSError:
            continue
    return total


def merge_node(
    nodes_by_id: dict[str, dict],
    node: dict,
    fallback_source_file: str,
) -> None:
    prepared = dict(node)
    prepared.setdefault("source_file", fallback_source_file)
    prepared.setdefault("source_location", "L1")

    existing = nodes_by_id.get(prepared["id"])
    if existing is None:
        nodes_by_id[prepared["id"]] = prepared
        return

    for field in ("source_file", "source_location", "label"):
        if not existing.get(field) and prepared.get(field):
            existing[field] = prepared[field]


def merge_edge(
    seen_edges: set[tuple[str, str, str, str]],
    merged_edges: list[dict],
    edge: dict,
    fallback_source_file: str,
) -> None:
    prepared = dict(edge)
    prepared.setdefault("source_file", fallback_source_file)
    prepared.setdefault("source_location", "L1")
    key = (
        prepared["source"],
        prepared["target"],
        prepared.get("relation", ""),
        prepared.get("confidence", ""),
    )
    if key in seen_edges:
        return

    seen_edges.add(key)
    merged_edges.append(prepared)


def merge_extractions(*parts: dict, fallback_source_file: str) -> dict:
    nodes_by_id: dict[str, dict] = {}
    seen_edges: set[tuple[str, str, str, str]] = set()
    merged_edges: list[dict] = []
    merged_hyperedges: list[dict] = []

    for part in parts:
        for node in part.get("nodes", []):
            merge_node(nodes_by_id, node, fallback_source_file)

        for edge in part.get("edges", []):
            merge_edge(seen_edges, merged_edges, edge, fallback_source_file)

        merged_hyperedges.extend(part.get("hyperedges", []))

    return {
        "nodes": list(nodes_by_id.values()),
        "edges": merged_edges,
        "hyperedges": merged_hyperedges,
        "input_tokens": 0,
        "output_tokens": 0,
    }


def build_detection_result(
    code_files: list[Path],
    document_files: list[Path],
) -> dict:
    relative_code = [str(path.relative_to(REPO_ROOT)) for path in code_files]
    relative_docs = [
        str(path.relative_to(REPO_ROOT)) for path in document_files
    ]
    return {
        "total_files": len(relative_code) + len(relative_docs),
        "total_words": count_words(code_files) + count_words(document_files),
        "files": {
            "code": relative_code,
            "document": relative_docs,
        },
    }


def write_json(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(data, indent=2, ensure_ascii=False) + "\n"
    path.write_text(payload, encoding="utf-8")


def build_component(component: ComponentSpec) -> None:
    output_dir = OUTPUT_ROOT / component.name
    output_dir.mkdir(parents=True, exist_ok=True)

    code_files = collect_code_files(component.code_patterns)
    document_files = collect_document_files(component.document_paths)
    if not code_files:
        raise RuntimeError(
            f"No code files matched for component {component.name}"
        )

    ast_extraction = extract(code_files)
    semantic_path = SEMANTIC_DIR / component.semantic_fragment
    semantic_extraction = json.loads(semantic_path.read_text(encoding="utf-8"))
    fallback_source = str(semantic_path.relative_to(REPO_ROOT))
    merged_extraction = merge_extractions(
        ast_extraction,
        semantic_extraction,
        fallback_source_file=fallback_source,
    )
    detection_result = build_detection_result(code_files, document_files)

    graph = build_from_json(merged_extraction)
    communities = cluster(graph)
    god_node_list = god_nodes(graph)
    surprise_list = surprising_connections(graph, communities)

    manifest = {
        "name": component.name,
        "description": component.description,
        "code_patterns": list(component.code_patterns),
        "document_paths": list(component.document_paths),
        "semantic_fragment": str(semantic_path.relative_to(REPO_ROOT)),
        "matched_code_files": detection_result["files"]["code"],
        "matched_document_files": detection_result["files"]["document"],
        "node_count": graph.number_of_nodes(),
        "edge_count": graph.number_of_edges(),
        "community_count": len(communities),
    }

    analysis = {
        "communities": {str(key): value for key, value in communities.items()},
        "cohesion": {},
        "god_nodes": god_node_list,
        "surprises": surprise_list,
    }
    report = generate(
        graph,
        communities,
        {},
        {},
        god_node_list,
        surprise_list,
        detection_result,
        {},
        component.name,
        None,
    )

    write_json(output_dir / ".graphify_extract.json", merged_extraction)
    write_json(output_dir / ".graphify_analysis.json", analysis)
    write_json(output_dir / "graph.json", json_graph.node_link_data(graph))
    write_json(output_dir / "component-manifest.json", manifest)
    (output_dir / "GRAPH_REPORT.md").write_text(report, encoding="utf-8")

    try:
        to_html(graph, communities, str(output_dir / "graph.html"))
    except ValueError as exc:
        error_path = output_dir / "graph.html.error.txt"
        error_path.write_text(str(exc), encoding="utf-8")

    print(
        f"{component.name}: {graph.number_of_nodes()} nodes, "
        f"{graph.number_of_edges()} edges, {len(communities)} communities"
    )


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Build separate graphify knowledge graphs "
            "for major khomeLib components."
        )
    )
    parser.add_argument(
        "components",
        nargs="*",
        help="Optional component names to build. Defaults to all components.",
    )
    parser.add_argument(
        "--list",
        action="store_true",
        help="List available components and exit.",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    if args.list:
        for component in COMPONENTS:
            print(f"{component.name}: {component.description}")
        return

    selected_names = args.components or [
        component.name for component in COMPONENTS
    ]
    unknown = [name for name in selected_names if name not in COMPONENT_MAP]
    if unknown:
        raise SystemExit(f"Unknown component(s): {', '.join(unknown)}")

    for name in selected_names:
        build_component(COMPONENT_MAP[name])


if __name__ == "__main__":
    main()
