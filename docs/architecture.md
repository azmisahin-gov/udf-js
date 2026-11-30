# Architecture

## Principles

1. The document model is independent from React, the browser DOM, ZIP libraries, and UDF XML details.
2. Format-specific behavior belongs in reader/writer adapters, not in the editor.
3. Unknown XML should be preserved when possible; it must not be silently discarded.
4. Browser and Node.js consumers should share the same core model.
5. A successful TypeScript build is not evidence of UYAP compatibility.

## Workspace

- `@udf-js/core`: document model and mutation helpers.
- `@udf-js/xml`: low-level XML escaping helpers.
- `@udf-js/container`: generic ZIP container primitives.
- `@udf-js/reader`: current container inspection prototype; semantic UDF parsing is pending.
- `@udf-js/writer`: writer interface contract; concrete UDF serialization is pending.
- `@udf-js/validator`: validation of the normalized in-memory model.
- `@udf-js/renderer`: basic HTML renderer.
- `@udf-js/editor-adapter`: adapter boundary between editors and the core model.
- `apps/web-editor`: browser-based prototype.

## Data flow

```text
UDF bytes -> container inspection -> XML parser -> UDF profile reader
           -> normalized document model
           -> editor / renderer / converters
           -> UDF profile writer -> container writer -> UDF bytes
```

The UDF profile reader/writer stages are deliberately not marked complete. Their implementation depends on verified examples from the official editor.

## Runtime boundaries

The core package must not import browser globals or Node.js file-system APIs. I/O adapters should be separate. The current web editor is a browser application and is not a server-side document processing service.
