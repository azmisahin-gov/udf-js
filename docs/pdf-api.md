# PDF API

`@udf-js/pdf` writes the normalized `UdfDocument` model to a real PDF. It runs
entirely in the browser (and in Node) with `pdf-lib`; no server, headless
browser or print dialog is involved. The output is a text PDF: characters stay
selectable, searchable and copyable.

## Usage

```ts
import { writePdf, type PdfFontSet } from "@udf-js/pdf";
import type { UdfDocument } from "@udf-js/core";

const fonts: PdfFontSet = {
  serifRegular: new Uint8Array(await (await fetch(serifRegularUrl)).arrayBuffer()),
  serifBold: /* ... */,
  serifItalic: /* ... */,
  serifBoldItalic: /* ... */,
  sansRegular: /* ... */,
  sansBold: /* ... */,
  sansItalic: /* ... */,
  sansBoldItalic: /* ... */,
  fallback: /* optional last-resort face */,
};

const bytes = await writePdf(document, {
  fonts,
  title: "Bilirkişi Raporu",
  author: "UDF-JS"
});
```

`writePdf` is asynchronous because fonts and image assets are embedded before
layout. The returned `Uint8Array` is the complete PDF file.

`fetchPdfFonts(baseUrl)` loads the bundled Liberation font files from a URL
(for example `new URL("fonts/", location.href)`). The editor imports the files
with Vite `?url` imports instead, so the production build can precache them in
the service worker.

## Fonts and Turkish text

PDF standard fonts use WinAnsi, which cannot encode `ş`, `ğ`, `İ` or `ı`.
Therefore every face is embedded as a TrueType font with an Identity-H encoding
and a ToUnicode map:

- `Liberation Serif` (metric-compatible with Times New Roman)
- `Liberation Sans` (metric-compatible with Arial)
- `Fallback.ttf`, a DejaVu Sans subset for glyphs missing from Liberation
  (for example `₺`, Greek, Cyrillic, arrows, box drawing and mathematical
  symbols)

Fonts are subset again by `pdf-lib` during embedding, so only the used glyphs
end up in the file. Characters missing from every embedded face become `?`.

## Layout

- Page size, orientation and margins come from `document.page`.
- Body text supports runs, bold/italic/underline/strikethrough,
  super/subscript, colour, highlight, alignment, indents, first-line indent,
  line spacing, space before/after, literal tabs and tab stops.
- Lists use the model's `bulleted` / `numbered` flags, `listId`, `listLevel`,
  `bulletType` and `numberType`.
- Tables support column widths, row heights, cell padding, background fills,
  per-edge borders (`solid`, `dashed`, `dotted`, `double`), vertical alignment,
  `colSpan`, `rowSpan` and nested tables.
- Images are embedded from `DocumentAsset` PNG/JPEG bytes. Missing dimensions
  are derived from the intrinsic size at 72 dpi. In the browser, GIF/BMP/WebP
  assets are rasterized to PNG first; Node falls back to a text placeholder.
- `document.background` (UDF `properties/bgImage`) is drawn behind the body on
  every page, using `bgImage*Margin` offsets.
- Header and footer blocks use `headerFOffset` / `footerFOffset` for their
  position. `startPage` / `stopPage` attributes select first-page-only,
  rest-of-document or numeric page ranges.
- `pageNumber-spec` bits are decoded: bit 32 centres, bit 64 right-aligns,
  bit 2048 appends the total page count with `pageNumber-seperator`.
  `pageNumber-pageStartNumStr` sets the starting value.
- Explicit `pageBreak` blocks start a new page; long paragraphs and table rows
  paginate automatically.
- `LineSpacing` is treated as a UDF increment over single spacing (0.08 -> 1.08),
  matching the reader/writer conversion. `Hanging` is folded into the model's
  left/first-line indents.
- `pages` can carry the editor's page plan (`PdfPagePlan[]`). Each slice names a
  block and optional paragraph/table ranges; the writer then forces the same
  page boundaries instead of paginating automatically. The editor uses this to
  keep on-screen and PDF page counts aligned.

## Limits

- Compressed UDF container: 200 MB.
- Expanded container: 500 MB.
- Single embedded image: 96 MB.

## Limitations

- A table header row is not repeated automatically after a page break.
- A `rowSpan` cell that crosses a page boundary is not split; it can overflow
  the page.
- Inline images are split out of their paragraph by the reader, so their exact
  inline position is approximated.
- Multiple header/footer sections are combined into one model section; their
  separate page ranges are not represented.
- Unknown XML elements, shapes and text boxes that the core model cannot
  represent are not drawn.
- SVG assets are not embedded; a text placeholder is written instead.
- There is no Turkish hyphenation, so justified lines may have wide gaps.
- Mixed page orientation and per-section page settings are not supported by the
  model yet.

These limitations are approximations of the editor preview, not a guarantee of
UYAP Editor print equivalence. Verify formal documents before filing.
