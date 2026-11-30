# UDF format research

This directory is the evidence-based format notebook for UDF-JS.

## Evidence labels

- **Observed** — directly present in a supplied file or reproduced in an official-editor output.
- **Official** — stated in documentation published by the responsible authority.
- **Community** — described by an independent project or community document.
- **Hypothesis** — plausible but not yet reproduced.
- **Unknown** — not enough evidence to define behavior safely.

## Current research documents

- [Observed UDF 1.8 structures](./observed-structures.md) — container/XML elements, text offsets, styles, tables, images, headers/footers, metadata, and open questions.
- [Supplied sample inventory](./sample-inventory.md) — structural counts from ten inspected files. Raw files and user document text are not stored in this repository.
- [Official document examples and correspondence rules](./official-template-sources.md) — Ministry/courthouse form sources versus general public-correspondence rules.

## Initial observed sample

The original XML sample contains:

- XML declaration with UTF-8 encoding.
- A `template` root with `format_id="1.8"`.
- A `content` element containing CDATA.
- A `properties/pageFormat` element with page format attributes.
- An `elements` section containing a paragraph and a content range with `startOffset` and `length`.
- A `styles` section containing `default` and `hvl-default` style entries.
- A resolver value of `hvl-default`.

The ten-file sample corpus expanded this to tables, nested tables, images, lists, header/footer, page breaks, and optional document metadata. These observations are documented separately and are not a complete normative schema.

## Required future fixtures

Only synthetic or fully sanitized files may be committed:

- empty document;
- plain text and multiple paragraphs;
- Turkish characters and supplementary Unicode;
- mixed character styles;
- paragraph alignment and spacing;
- tables with merged cells and nested tables;
- images;
- headers and footers;
- page numbering and page breaks;
- portrait and landscape pages;
- document with unknown or extension elements;
- optional document metadata without identifying values.

For each fixture, record the official editor version and how the file was created.

## Reader implementation status

The repository now implements a bounded XML parser and a source-preserving UDF reader. It deliberately keeps the generic XML tree and original source instead of translating ambiguous numeric offsets, alignment values, page formats, or page-number tokens into guessed semantics.

- The reader uses only `content.xml` for its XML parse; other archive entries are retained as opaque byte payloads.
- DTDs, external identifiers, and custom entity declarations are rejected by the XML parser.
- The ZIP central directory is checked for entry limits, declared expansion size, duplicate names, unsafe paths, encryption, and unsupported compression before extraction.
- The original archive bytes are retained for a no-edit exact export. This is not a modified-document writer.

See [Reader API and safety model](../reader-api.md) for API usage and exact limitations.
