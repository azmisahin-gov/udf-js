# UDF format research

This directory is the evidence-based format notebook for UDF-JS.

## Evidence labels

- **Observed** — directly present in a supplied file or reproduced in an official-editor output.
- **Official** — stated in documentation published by the responsible authority.
- **Community** — described by an independent project or community document.
- **Hypothesis** — plausible but not yet reproduced.
- **Unknown** — not enough evidence to define behavior safely.

## Initial observed sample

The supplied XML template contains:

- XML declaration with UTF-8 encoding.
- A `template` root with `format_id="1.8"`.
- A `content` element containing CDATA.
- A `properties/pageFormat` element with page format attributes.
- An `elements` section containing a paragraph and a content range with `startOffset` and `length`.
- A `styles` section containing `default` and `hvl-default` style entries.
- A resolver value of `hvl-default`.

This is a small template sample, not a complete UDF specification. It does not prove the full container structure or the encodings for tables, images, page numbering, signatures, or other object types.

## Required fixtures

Only synthetic or fully sanitized files may be committed:

- empty document;
- plain text and multiple paragraphs;
- Turkish characters and supplementary Unicode;
- mixed character styles;
- paragraph alignment and spacing;
- tables with merged cells;
- images;
- headers and footers;
- page numbering and page breaks;
- portrait and landscape pages;
- document with unknown or extension elements.

For each fixture, record the official editor version and how the file was created.
