# UDF-JS

A TypeScript toolkit for inspecting, reading, and experimentally creating UDF documents, with a browser-based local file inspector. The project is evidence-driven: structures not confirmed against representative UYAP Editor output are preserved as source data rather than guessed.

> **Status: active development; UYAP Editor 5.4.20 validation in progress.** The repository contains a source-preserving UDF reader, a normalized model, an A4 UDF writer, and a browser editor with templates. Lists, page numbers, page breaks, nested tables, named styles and images are validated against UYAP Editor 5.4.20. Unknown XML elements inside `content.xml` are still not preserved after edits. Verify generated documents in UYAP Editor before formal or legal use; do not use this project as the sole replacement for UYAP Editor.

## Live editor and desktop install

- **Editor:** https://azmisahin-gov.github.io/udf-js/editor/
- **Site:** https://azmisahin-gov.github.io/udf-js/

**Install as a desktop app (PWA):** open the editor in Chrome or Edge, then use the install
icon in the address bar (or menu → “Install UDF-JS”). The app gets a desktop icon, works
offline, and checks for updates. On iOS/Android use “Add to Home Screen”.

**Updates:** every push to `main` deploys the new build. Installed apps check for a new
version on focus and every 30 minutes; when one is ready the editor shows
“Yeni bir sürüm hazır — Yenile”. Drafts are autosaved before reload.

## Editor at a glance

- **35 synthetic templates** in 6 categories (official correspondence, petitions,
  business, internal reports, personal/career, English), including a page-numbered
  **Bilirkişi Raporu**.
- Rich text, real UYAP lists, tables (nested tables in the model), images,
  headers/footers, page numbers, page breaks, paragraph spacing, find & replace,
  undo/redo, autosave drafts, browser-side PDF and Word export, and print.
- Header/footer **page-number panel** (alignment, total pages, prefix/suffix,
  start number, font size) that is rendered in the editor, thumbnails, PDF and Word.
- Custom page margins in millimetres, header/footer offsets, page orientation,
  paragraph left/right/first-line indents, text highlight, table-cell background
  and vertical alignment, table-cell merge/split, and **borderless / bordered
  table** controls with border color and width.
- **Tab** inserts a real UDF tab; **Enter** splits paragraphs in the body,
  header/footer and table cells; **Paragraph add** and quick indent buttons keep
  the caret in the new paragraph.
- Automatic pagination in the editor (DOM-measured heights), paragraph splitting
  at line boundaries, table splitting at row boundaries, a real page counter,
  previous/next controls, a page picker and a page-thumbnail panel. PDF export
  follows the editor's page plan, so page counts and paragraph/table fragments
  stay aligned.
- Host integration through URL handoff, `postMessage` and `window.UdfJsEditor`;
  Akis and CDR Analiz can open a model, let the user edit it, and receive the
  edited UDF back.
- Zoom presets (50–200%) with fit-page and fit-width modes.

## Current capabilities

- Read ZIP-based UDF candidates and inspect their archive entries.
- Extract readable plain text in document order, with paragraph breaks, table-cell separators, and separate header/footer sections.
- Group likely Turkish official-letter fields (such as number, subject, recipient, reference, signature, attachments, and distribution) with explicit heuristic confidence and a plain-text fallback.
- Build an approximate, source-aware page preview with page breaks, headers/footers, resolver-selected base styles, recursive tables, common lists, ARGB colors, and PNG/JPEG/GIF image previews.
- Map page headers/footers and their raw attributes, paragraph spacing, literal tab runs and raw TabSet values, richer character marks, table widths/heights, cell fills, per-edge borders and vertical alignment into the expanded core model.
- Convert a supported subset of source UDF structures into the normalized core model through a guarded adapter that reports every detected omission and requires explicit lossy-conversion approval.
- Create new UDF 1.8 ZIP files from the normalized core model, with A4 page settings, raw page-section/page-number attributes, TabSet and literal tab nodes, paragraph spacing and rich text marks, recursive tables with cell formatting and spans, page breaks, and PNG/JPEG/GIF assets. Heterogeneous per-edge border styles are rejected when they cannot be represented without loss. Unsupported page sizes and unknown XML extensions are rejected by default.
- Create a basic A4 UDF directly in the browser from plain text, with selectable page orientation and paragraph alignment.
- Export the normalized model to a real, text-searchable PDF entirely in the browser (`@udf-js/pdf`): pagination, Turkish/Greek/Cyrillic glyphs through embedded fonts, lists, tables (nested tables and cell spans), PNG/JPEG images (GIF/BMP/WebP rasterized in the browser), letterhead/background images, headers/footers with page ranges and page-number total fields. No server or headless browser is required.
- Export the normalized model to a real `.docx` entirely in the browser (`@udf-js/docx`): paragraphs and runs, tables, PNG/JPEG/GIF/BMP images, headers/footers, page numbers and page breaks. Word performs its own pagination.
- Preflight ZIP central-directory metadata, archive entry count, declared expansion size, duplicate paths, encryption flags, compression methods, and unsafe paths before extraction.
- Parse `content.xml` without resolving DTDs, external resources, or custom entities.
- Preserve the original XML source, node order, attributes, comments, CDATA, and unknown element trees.
- Keep the complete original UDF byte array and download it unchanged through the browser inspector.
- Process files locally in the browser; the editor does not upload their contents.

## Opening documents handed off by other apps

The editor accepts a document from another application without a file dialog, and it can send the
edited UDF back to the host. The full contract, payload shapes, message table and security notes live
in [`docs/integration.md`](docs/integration.md). Akis and CDR Analiz are supported through the same
stable surface.

- `?import=<key>` — JSON draft stored in `localStorage` under `<key>` (same origin, no URL size limit).
  The key is removed only after the document is adopted successfully; an existing autosave draft is
  preserved under `udf-js:draft:v1:prev` instead of being overwritten.
- `#udf=<base64url>` — the same JSON draft encoded in the URL fragment. Works across origins
  (for example when the sending app and the editor are on different hosts) and for small reports.
- `?importFile=<key>` — a generated `.udf` (zip) document stored as base64 under `<key>`; the editor
  runs its normal reader, so the result is the same as opening the file with **Open**.
- `#udffile=<base64url>` — the same UDF bytes in the URL fragment (cross-origin, small documents).
- `postMessage` — hosts can send `udf-js:open`, request the current document, save, or export.
- `window.UdfJsEditor` — same-origin iframe API (`openModel`, `openUdf`, `getModel`, `save`,
  `sendToHost`, `exportPdf`, `exportWord`).
- `?embed=1` — compact host-embedded chrome; `?parentOrigin=` restricts inbound messages;
  `?returnUrl=` and `?source=` are carried back in editor events.

```ts
import { buildHandoffUrl } from "@udf-js/editor-adapter";

const url = buildHandoffUrl("https://azmisahin-gov.github.io/udf-js/editor/", {
  model,
  fileName: "rapor.udf",
  storage: window.localStorage,          // same-origin; omit for a #udf fragment
  parentOrigin: "https://akis.example",
  returnUrl: "https://akis.example/rapor/123",
  embed: true,
  sendOnSave: true,
  source: "akis"
});
window.open(url, "_blank");
```

The payload is the same envelope the editor autosaves (`packages/editor-adapter` `serializeDraft`),
so models built with `@udf-js/core` round-trip. The editor validates and normalizes incoming models,
shows a short "document transferred" notice, and posts `udf-js:document-saved` with the edited UDF
bytes after **Save** or **Send**.

## Packages and applications

- `packages/core` — runtime-neutral document model and primitives, including page sections and rich table/text formatting.
- `packages/xml` — source-preserving, bounded XML parser and helpers.
- `packages/container` — ZIP preflight, extraction and archive writing primitives.
- `packages/reader` — source-preserving UDF reader, approximate preview, and guarded conversion into the normalized model.
- `packages/writer` — experimental UDF 1.8 XML/ZIP serializer for supported normalized structures.
- `packages/validator` — normalized document model validation.
- `packages/renderer` — HTML rendering for normalized body, header/footer sections, page-number placeholders, tab runs, text marks and per-edge table formatting.
- `packages/pdf` — browser-side PDF writer for the normalized model: text layout, pagination, lists, tables, images, headers/footers and embedded Turkish-capable fonts.
- `packages/docx` — browser-side DOCX writer for the normalized model: paragraphs, tables, images, headers/footers, page numbers and page breaks.
- `apps/web-editor` — browser-based UDF document studio: preview, source-preserving editing, raw inspection, an in-app synthetic sample and new-document creation.
- `apps/playground` — runnable SDK examples for creating, reading, rendering and round-tripping documents.
- `docs/format-spec` — observed format structures, sample inventory, and official reference sources.

## Quick start

Requirements: Node.js 22 or later and pnpm 10 or later.

```bash
corepack enable
pnpm install
pnpm dev
pnpm test
pnpm typecheck
pnpm build
```

Open the web editor at `/editor/`. It opens directly on a blank A4 page. Use **Open** to
load a local `.udf` file (or drag one onto the page), **Save** to download the edited UDF,
**PDF** to download a real, text-searchable PDF generated in the browser, **Word** to
download a `.docx`, **New** for a blank document, and **Sample** for a synthetic official letter with a logo, chart, table
and an image inside a table cell. The editor supports in-page text editing, text marks,
alignment, tables, page breaks and image insertion; images fit inside table cells and
wide tables are scaled to the page width. Long content is paginated automatically and
the status bar shows the current page with previous/next controls.

Runnable SDK examples live in `apps/playground`:

```bash
pnpm --filter @udf-js/playground demo
```

## Reader SDK example

```ts
import { extractUdfPlainText, readUdf, writeOriginalUdf } from "@udf-js/reader";

const bytes = new Uint8Array(await file.arrayBuffer());
const document = readUdf(bytes);

console.log(document.formatId);
console.log(document.entryInfo);
console.log(document.contentTextPool);
console.log(extractUdfPlainText(document).text);

// This is a no-edit preservation export. It does not serialize changed content.
const originalBytes = writeOriginalUdf(document);
```

## Writer SDK example

```ts
import { createDocument, addParagraph } from "@udf-js/core";
import { writeUdf } from "@udf-js/writer";

const draft = createDocument();
addParagraph(draft, "T.C.", { alignment: "center" });
addParagraph(draft, "Yeni belge metni");

const udfBytes = await writeUdf(draft);
```

## Important compatibility boundary

The supplied ten-file corpus demonstrates UDF 1.8 templates, shared text pools, offsets, paragraphs, tables, nested tables, images, headers/footers, page breaks, styles, and optional metadata. It does not establish every offset unit, enum meaning, measurement unit, or editor-version variant. The Reader therefore exposes a generic XML tree and original source alongside a guarded adapter for a limited normalized subset. Unsupported structures are reported; the adapter does not claim lossless conversion.

The Writer creates new UDF 1.8 archives from the normalized core model. It preserves modeled headers/footers (including opaque `pageNumber-*` fields), real lists, named styles (`description`, `FONT_ATTRIBUTE_KEY`), page breaks, nested tables and images. Files with no edits are written back byte-for-byte, and archive entries other than `content.xml` are preserved. It still supports A4 only, rejects unknown XML extensions by default, and does not preserve unknown XML elements after edits; mixed page orientation / section-level page settings are not modeled. The page preview is approximate; exact pagination and full UYAP Editor equivalence remain unverified.

## Releases and updates

- `main` → GitHub Pages (editor + site) on every push.
- Tags `v*` → GitHub Release with a downloadable `udf-js-editor-v*.zip` bundle (built from `apps/web-editor/dist`).
- Installed PWA users get an in-app update prompt; drafts are saved before reload.
- When tagging, bump `apps/web-editor/package.json` and update [`CHANGELOG.md`](CHANGELOG.md).

Never commit confidential, personal, or unredacted legal documents. Public fixtures must be synthetic or fully sanitized.

## Documentation

- [Getting started (Turkish)](docs/baslangic.md)
- [How UDF works (Turkish)](docs/format-spec/udf-nasil-calisir.md)
- [UYAP compatibility notes](docs/format-spec/uyap-uyumluluk-notlari.md)
- [UYAP fixture workflow (black-box)](docs/format-spec/uyap-fixture-workflow.md)
- [Reader API and safety model](docs/reader-api.md)
- [Experimental Writer API and supported mappings](docs/writer-api.md)
- [Observed UDF 1.8 structures](docs/format-spec/observed-structures.md)
- [Supplied sample inventory](docs/format-spec/sample-inventory.md)
- [Official form examples versus correspondence rules](docs/format-spec/official-template-sources.md)
- [Host integration contract (Akis, CDR Analiz)](docs/integration.md)
- [Editor audit report and action plan](docs/editor-denetim-raporu.md)
- [Development roadmap](docs/development-roadmap.md)
- [Changelog](CHANGELOG.md)
- [Runnable SDK examples](apps/playground/README.md)

## License

MIT. See [LICENSE](LICENSE).
