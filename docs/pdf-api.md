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
- `Fallback.ttf`, a small DejaVu Sans subset for glyphs missing from Liberation
  (for example `₺`, arrows and mathematical symbols)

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
  are derived from the intrinsic size at 72 dpi.
- Header and footer blocks repeat on every page. `pageNumber-*` attributes
  produce a page number; `pageNumber-pageStartNumStr` sets the starting value.
- Explicit `pageBreak` blocks start a new page; long paragraphs and table rows
  paginate automatically.

## Limitations

- The `pageNumber-spec` value is still opaque. Page numbers are centred and the
  total-page count is not inferred from the spec.
- A table header row is not repeated automatically after a page break.
- A `rowSpan` cell that crosses a page boundary is not split; it can overflow
  the page.
- GIF and SVG assets are not embedded; a text placeholder is written instead.
- There is no Turkish hyphenation, so justified lines may have wide gaps.
- Mixed page orientation and per-section page settings are not supported by the
  model yet.

These limitations are approximations of the editor preview, not a guarantee of
UYAP Editor print equivalence. Verify formal documents before filing.
