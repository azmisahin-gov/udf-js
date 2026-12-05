# UDF-JS

A TypeScript toolkit for inspecting, reading, and experimentally creating UDF documents, with a browser-based local file inspector. The project is evidence-driven: structures not confirmed against representative UYAP Editor output are preserved as source data rather than guessed.

> **Status: experimental reader and writer.** The repository contains a source-preserving UDF ZIP/XML reader, a browser inspector, and an initial writer for creating new normalized A4 UDF documents. The Writer does not yet edit existing UDF files losslessly or guarantee UYAP Editor compatibility. Do not use it as a replacement for UYAP Editor.

## Current capabilities

- Read ZIP-based UDF candidates and inspect their archive entries.
- Extract readable plain text in document order, with paragraph breaks, table-cell separators, and separate header/footer sections.
- Group likely Turkish official-letter fields (such as number, subject, recipient, reference, signature, attachments, and distribution) with explicit heuristic confidence and a plain-text fallback.
- Build an approximate, source-aware page preview with page breaks, headers/footers, resolver-selected base styles, recursive tables, common lists, ARGB colors, and PNG/JPEG/GIF image previews.
- Map page headers/footers and their raw attributes, paragraph spacing, literal tab runs and raw TabSet values, richer character marks, table widths/heights, cell fills, per-edge borders and vertical alignment into the expanded core model.
- Convert a supported subset of source UDF structures into the normalized core model through a guarded adapter that reports every detected omission and requires explicit lossy-conversion approval.
- Create new UDF 1.8 ZIP files from the normalized core model, with A4 page settings, raw page-section/page-number attributes, TabSet and literal tab nodes, paragraph spacing and rich text marks, recursive tables with cell formatting and spans, page breaks, and PNG/JPEG/GIF assets. Heterogeneous per-edge border styles are rejected when they cannot be represented without loss. Unsupported page sizes and unknown XML extensions are rejected by default.
- Create a basic A4 UDF directly in the browser from plain text, with selectable page orientation and paragraph alignment.
- Preflight ZIP central-directory metadata, archive entry count, declared expansion size, duplicate paths, encryption flags, compression methods, and unsafe paths before extraction.
- Parse `content.xml` without resolving DTDs, external resources, or custom entities.
- Preserve the original XML source, node order, attributes, comments, CDATA, and unknown element trees.
- Keep the complete original UDF byte array and download it unchanged through the browser inspector.
- Process files locally in the browser; the editor does not upload their contents.

## Packages and applications

- `packages/core` — runtime-neutral document model and primitives, including page sections and rich table/text formatting.
- `packages/xml` — source-preserving, bounded XML parser and helpers.
- `packages/container` — ZIP preflight, extraction and archive writing primitives.
- `packages/reader` — source-preserving UDF reader, approximate preview, and guarded conversion into the normalized model.
- `packages/writer` — experimental UDF 1.8 XML/ZIP serializer for supported normalized structures.
- `packages/validator` — normalized document model validation.
- `packages/renderer` — HTML rendering for normalized body, header/footer sections, page-number placeholders, tab runs, text marks and per-edge table formatting.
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
**New** for a blank document, and **Sample** for a synthetic official letter with a logo,
chart, table and an image inside a table cell. The editor supports in-page text editing,
text marks, alignment, tables, page breaks and image insertion; images fit inside table
cells and wide tables are scaled to the page width.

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

The Writer can create new UDF 1.8 archives from the normalized core model, but it is not yet a source-preserving edit operation for uploaded files. It rejects unknown XML extensions by default, supports A4 only, and does not model headers/footers, page-number fields, tab stops, or every table/text property. Semantic read/edit/write round-trip compatibility and official UYAP Editor interoperability remain unverified. The page preview is approximate; exact pagination and full UYAP Editor equivalence remain unverified.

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
- [Development roadmap](docs/development-roadmap.md)
- [Runnable SDK examples](apps/playground/README.md)

## License

MIT. See [LICENSE](LICENSE).
