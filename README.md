# UDF-JS

A TypeScript toolkit for inspecting and reading UDF documents, with a browser-based local file inspector. The project is evidence-driven: structures not confirmed against representative UYAP Editor output are preserved as source data rather than guessed.

> **Status: experimental reader.** The repository now contains a source-preserving UDF ZIP/XML reader and browser inspector. It does not yet edit and reserialize documents. Do not use it as a replacement for UYAP Editor or for producing legal filings.

## Current capabilities

- Read ZIP-based UDF candidates and inspect their archive entries.
- Extract readable plain text in document order, with paragraph breaks, table-cell separators, and separate header/footer sections.
- Group likely Turkish official-letter fields (such as number, subject, recipient, reference, signature, attachments, and distribution) with explicit heuristic confidence and a plain-text fallback.
- Build an approximate, source-aware page preview with page breaks, headers/footers, resolver-selected base styles, recursive tables, common lists, ARGB colors, and PNG/JPEG/GIF image previews.
- Preflight ZIP central-directory metadata, archive entry count, declared expansion size, duplicate paths, encryption flags, compression methods, and unsafe paths before extraction.
- Parse `content.xml` without resolving DTDs, external resources, or custom entities.
- Preserve the original XML source, node order, attributes, comments, CDATA, and unknown element trees.
- Keep the complete original UDF byte array and download it unchanged through the browser inspector.
- Process files locally in the browser; the editor does not upload their contents.

## Packages and applications

- `packages/core` — runtime-neutral document model and primitives.
- `packages/xml` — source-preserving, bounded XML parser and helpers.
- `packages/container` — ZIP preflight, extraction and archive writing primitives.
- `packages/reader` — source-preserving UDF reader.
- `packages/writer` — future semantic UDF serializer contract; not implemented.
- `packages/validator` — normalized document model validation.
- `packages/renderer` — HTML rendering for the normalized model.
- `apps/web-editor` — browser-based UDF file inspector.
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

Open the web inspector at `/editor/`, select a local `.udf` file, review its archive entries and `content.xml`, and download the original file unchanged.

## SDK example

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

## Important compatibility boundary

The supplied ten-file corpus demonstrates UDF 1.8 templates, shared text pools, offsets, paragraphs, tables, nested tables, images, headers/footers, page breaks, styles, and optional metadata. It does not establish every offset unit, enum meaning, measurement unit, or editor-version variant. The Reader therefore exposes a generic XML tree and original source instead of flattening structures into an incomplete editor model.

The Writer does not yet generate modified UDF files. Exact no-edit preservation is supported; semantic write/round-trip compatibility is not. The page preview maps common A4/orientation/alignment values, point-like margins and spacing, resolver-selected base styles, common list markers, table fills/borders/spans/column widths, and PNG/JPEG/GIF image previews. Unknown page sizes use an A4 fallback; exact pagination, tab stops, page-number fields, and full UYAP Editor equivalence remain unverified.

Never commit confidential, personal, or unredacted legal documents. Public fixtures must be synthetic or fully sanitized.

## Documentation

- [Reader API and safety model](docs/reader-api.md)
- [Observed UDF 1.8 structures](docs/format-spec/observed-structures.md)
- [Supplied sample inventory](docs/format-spec/sample-inventory.md)
- [Official form examples versus correspondence rules](docs/format-spec/official-template-sources.md)
- [Development roadmap](docs/development-roadmap.md)

## License

MIT. See [LICENSE](LICENSE).
