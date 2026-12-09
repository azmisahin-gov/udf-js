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
- [x] Expand the model for recursive tables, images, page headers/footers, paragraph spacing and rich text/table formatting.

## Phase 2 — Reader

- [x] Inspect ZIP central-directory metadata before extraction.
- [x] Apply archive entry, compressed-size, and declared uncompressed-size limits.
- [x] Reject duplicate/unsafe paths, encrypted entries, unsupported compression, and ZIP64 archives.
- [x] Parse XML with size, node-count, and nesting limits; reject DTDs and custom/external entities.
- [x] Preserve original content.xml source, unknown XML nodes/attributes, and all archive entry payloads.
- [x] Provide a no-edit export that returns the exact original UDF bytes.
- [x] Extract readable plain text from shared text-pool offsets, preserving paragraph order and flattening table cells with separators.
- [x] Add a guarded adapter for a limited supported subset; report unsupported source structures and require explicit lossy-conversion approval.
- [ ] Map remaining verified UDF structures to the normalized model without losing source details.
- [ ] Add reader tests against sanitized exports from multiple official UYAP Editor versions.

## Phase 3 — Writer

- [x] Define the writer API contract.
- [x] Serialize the supported normalized A4 structures to UDF 1.8 XML/ZIP, rejecting unsupported page sizes and unknown extensions by default.
- [x] Implement code-point offset calculation with explicit supplementary-Unicode test cases.
- [x] Map a supported Reader subset to the normalized model with explicit loss reporting and opt-in.
- [ ] Preserve unsupported source nodes and archive entries through an editable read/write cycle.
- [ ] Produce modified containers that open in the official editor.
- [ ] Add semantic round-trip and compatibility tests.

## Phase 4 — Rich content

- [x] Recursive tables, merged cells, and nested tables in the normalized Writer model.
- [x] PNG/JPEG/GIF image asset embedding with signature checks and dimensions.
- [x] Page breaks and common list markers in the preview layer.
- [x] Model and serialize page headers/footers, common rich text marks, paragraph indentation/spacing, literal tab nodes and raw TabSet values.
- [x] Preserve raw page-number attributes and render a clearly marked unresolved field placeholder.
- [x] Model, import and render independent table-cell edge borders.
- [x] Calculate dynamic page-number/total-page fields in the editor, PDF and DOCX writers.
- [ ] Serialize heterogeneous per-edge border styles if a verified UDF encoding is found; otherwise keep strict refusal.
- [x] Add an approximate page preview model for observed paragraphs, resolver styles, lists, character marks, recursive tables, image formats, headers/footers, page geometry and page breaks.
- [ ] Verify page geometry, orientation, alignment codes, spacing, list semantics, and table pagination against official-editor fixtures.

## Phase 5 — Web editor

- [x] Browser-local UDF file opening and source inspection.
- [x] Single-page A4 editor with in-page text editing, formatting, tables, page breaks, image insertion (including inside table cells), drag-and-drop opening and an in-app synthetic sample document.
- [x] Show archive entries, format identifier, and the text pool.
- [x] Show a readable plain-text view with copy support, table separators, and separate header/footer text.
- [x] Show heuristic official-letter field groups with confidence and a plain-text fallback.
- [x] Download the original UDF unchanged.
- [x] Add the first guarded document model adapter with issue reporting.
- [x] Rich-text editing, page-number panel, page settings, table cell merge/split and highlight.
- [x] Show an approximate page preview from observed XML structure with explicit unresolved-setting warnings.
- [ ] Reproduce exact page geometry and pagination from verified UYAP Editor mappings.
- [x] Import/export for edited UDF documents after Writer validation.
- [x] Host handoff through URL, `postMessage` and `window.UdfJsEditor` for Akis/CDR Analiz.

## Phase 6 — Release

- [ ] Package API review and semver policy.
- [ ] npm publishing automation.
- [x] Security review, documentation, examples, and release notes.
- [ ] Official-editor interoperability test and release acceptance.

## Phase 7 — Host integration

- [x] Stable URL handoff for models and UDF bytes (`?import`, `#udf`, `?importFile`, `#udffile`).
- [x] `postMessage` protocol with ready/load/change/save/export events.
- [x] Same-origin `window.UdfJsEditor` API.
- [x] `embed`, `parentOrigin`, `returnUrl`, `sendOnSave` and `source` options.
- [x] Payload normalization, validation and size limits.
- [x] Akis/CDR Analiz integration contract in `docs/integration.md`.
- [ ] Version matrix test against the live Akis and CDR Analiz applications.

## Current release boundary

The project now has a source-preserving reader, a normalized model, an A4 UDF writer, a browser editor with page-number/page-settings/table-cell editing, PDF/DOCX export, and a stable host handoff contract for Akis and CDR Analiz. The guarded adapter still reports lossy conversions, unknown XML inside `content.xml` is not preserved after edits, mixed page orientation is not modeled, and exact UYAP Editor pagination is not guaranteed. Verify generated output in the official editor before formal or legal use.
