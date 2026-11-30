# Development roadmap

## Phase 0 — Format evidence and fixtures

- [x] Inspect ten supplied UDF archives and inventory their XML/container structures.
- [x] Record observed document nodes, common attributes, and unresolved format questions.
- [x] Identify public Ministry/courthouse form examples and distinguish them from the UDF technical format.
- [ ] Build a sanitized fixture suite from synthetic documents.
- [ ] Verify container layout and element encodings with additional official-editor versions.
- [ ] Resolve text offset units, enum values, and page measurement units.

## Phase 1 — Core model

- [x] Define initial document, page, block, run, style, and asset types.
- [x] Define basic paragraph and page-break helper APIs.
- [ ] Expand the model for recursive tables, images, page headers/footers, and unknown extensions without losing source details.

## Phase 2 — Reader

- [x] Inspect ZIP central-directory metadata before extraction.
- [x] Apply archive entry, compressed-size, and declared uncompressed-size limits.
- [x] Reject duplicate/unsafe paths, encrypted entries, unsupported compression, and ZIP64 archives.
- [x] Parse XML with size, node-count, and nesting limits; reject DTDs and custom/external entities.
- [x] Preserve original content.xml source, unknown XML nodes/attributes, and all archive entry payloads.
- [x] Provide a no-edit export that returns the exact original UDF bytes.
- [x] Extract readable plain text from shared text-pool offsets, preserving paragraph order and flattening table cells with separators.
- [ ] Map verified UDF structures to a normalized document model.
- [ ] Add reader tests against sanitized exports from multiple official UYAP Editor versions.

## Phase 3 — Writer

- [x] Define the writer API contract.
- [ ] Serialize verified structures only.
- [ ] Implement offset calculation with explicit Unicode test cases.
- [ ] Produce modified containers that open in the official editor.
- [ ] Add semantic round-trip and compatibility tests.

## Phase 4 — Rich content

- [ ] Recursive tables, merged cells, nested tables, and cell formatting.
- [ ] Images and placement semantics.
- [ ] Headers, footers, lists, page breaks, and page numbering.
- [x] Add an approximate page preview model for observed paragraphs, resolver styles, lists, character marks, recursive tables, image formats, headers/footers, page geometry and page breaks.
- [ ] Verify page geometry, orientation, alignment codes, spacing, list semantics, and table pagination against official-editor fixtures.

## Phase 5 — Web editor

- [x] Browser-local UDF file opening and source inspection.
- [x] Show archive entries, format identifier, and the text pool.
- [x] Show a readable plain-text view with copy support, table separators, and separate header/footer text.
- [x] Show heuristic official-letter field groups with confidence and a plain-text fallback.
- [x] Download the original UDF unchanged.
- [ ] Rich-text editing and document model adapter.
- [x] Show an approximate page preview from observed XML structure with explicit unresolved-setting warnings.
- [ ] Reproduce exact page geometry and pagination from verified UYAP Editor mappings.
- [ ] Import/export for edited UDF documents after Writer validation.

## Phase 6 — Release

- [ ] Package API review and semver policy.
- [ ] npm publishing automation.
- [ ] Security review, documentation, examples, and release notes.
- [ ] Official-editor interoperability test and release acceptance.

## Current release boundary

The project now has an experimental, source-preserving reader and local browser inspector. It is not a full UDF editor or writer. It does not rewrite modified content, and it has not been declared compatible with every UYAP Editor version. Do not rely on it to create, revise, or submit legal documents.
