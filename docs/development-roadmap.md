# Development roadmap

## Phase 0 — Format evidence and fixtures

- [x] Inspect ten supplied UDF archives and inventory their XML/container structures.
- [x] Record observed document nodes, common attributes, and unresolved format questions.
- [x] Identify public Ministry/courthouse form examples and distinguish them from the UDF technical format.
- [ ] Build a sanitized fixture suite from synthetic documents.
- [ ] Verify container layout and element encodings with additional official-editor versions.
- [ ] Resolve text offset units, enum values, and page measurement units.

## Phase 1 — Core model

- Define document, page, block, run, style, and asset types.
- Define stable mutation APIs.
- Define unknown-content preservation behavior.

## Phase 2 — Reader

- Inspect the container safely.
- Parse XML without external entity expansion.
- Map verified UDF structures to the document model.
- Report unsupported and preserved structures.

## Phase 3 — Writer

- Serialize only verified structures.
- Implement offset calculation with explicit Unicode test cases.
- Produce containers that open in the official editor.
- Add round-trip and compatibility tests.

## Phase 4 — Rich content

- Tables, merged cells, nested tables, images, headers, footers, lists, page breaks, and page numbering.
- Add renderer support and compatibility fixtures for every feature.

## Phase 5 — Web editor

- Rich-text editing and document model adapter.
- Page-oriented preview.
- Import/export through the SDK.
- Browser-local file processing by default.

## Phase 6 — Release

- Package API review and semver policy.
- npm publishing automation.
- Security review, documentation, examples, and release notes.

## Current release boundary

The repository is a working foundation, not a production-ready UDF SDK. Full UDF reading/writing is blocked on representative sanitized fixtures, verified offset/enum mappings, and compatibility checks in the official editor.
