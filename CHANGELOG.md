# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.1.0-beta] - 2026-08-17

### Added
- Chat last-turn regenerate and edit without conversation branching.
- Reader sticky chrome, zen as the single focus-mode, and notes/highlights via `/me/notes`.
- Author-first catalog workspace and operator `DataTable` on TanStack Table.
- INPX ingestion support, scan-job live status, and LLM stream/routing surfaces.
- Open-source bootstrap package: LICENSE, SECURITY, CONTRIBUTING, CODE_OF_CONDUCT, issue/PR templates, CI workflow.

### Changed
- Completed the staged frontend UI baseline: shell, catalog, reader, and operator forms/tables.
- Chat is the primary post-login destination; catalog and operator kickers are aligned with the product/operator split.
- License model switched from MIT to Apache-2.0 and added `NOTICE` for attribution continuity.

## [1.0.0-beta] - 2026-06-22

### Added
- Stable quality gates via `task quality`.
- Version surface validation via `task version:check`.
- Structured documentation hubs for product, operator, and developer audiences.
