# UDF-JS

A TypeScript toolkit for inspecting, reading, creating, validating, and rendering UDF documents, with a browser-based editor built on the same document model.

> **Status: early development.** The repository currently contains the project foundation. UDF 1.8 compatibility is being documented and verified against real documents. Do not assume complete compatibility or use this project for legal filing workflows yet.

## Project goals

- Provide a reusable, runtime-neutral document model.
- Read and write UDF containers without coupling the SDK to a UI framework.
- Preserve unknown XML structures where possible to avoid silent data loss.
- Build a browser editor that uses the same SDK as third-party applications.
- Verify compatibility with the UYAP Document Editor using sanitized fixtures and round-trip tests.

## Repository layout

- `apps/web-editor` — browser-based document editor.
- `apps/playground` — SDK examples and manual experiments.
- `apps/docs` — project documentation site.
- `packages/core` — document model and core types.
- `packages/xml` — XML parsing and serialization helpers.
- `packages/container` — UDF ZIP/container handling.
- `packages/reader` — UDF-to-document reader.
- `packages/writer` — document-to-UDF writer.
- `packages/validator` — structural and compatibility validation.
- `packages/renderer` — HTML rendering.
- `packages/editor-adapter` — editor/document-model adapter.
- `tests/fixtures` — sanitized test documents only.

## Development

Requirements: Node.js 22 or later and pnpm 9 or later.

```bash
corepack enable
pnpm install
pnpm dev
pnpm test
pnpm typecheck
pnpm build
```

## Compatibility policy

The XML sample currently available in the project discussion establishes only a small part of the document structure. Container layout, offsets, tables, images, headers, footers, and other element encodings must be verified with representative files produced by the official editor.

Never commit confidential, personal, or unredacted legal documents. Use synthetic or fully sanitized fixtures.

## GitHub Pages

The documentation and editor are intended to be published from this repository by GitHub Actions. The Pages workflow will build the static site and publish the generated artifact.

## License

MIT. See [LICENSE](LICENSE).
