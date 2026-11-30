# Contributing

Thank you for considering a contribution to UDF-JS.

## Before opening a pull request

1. Open or find an issue describing the change.
2. Keep format assumptions separate from verified behavior.
3. Add a sanitized fixture or a synthetic test when changing parsing or serialization.
4. Run `pnpm test`, `pnpm typecheck`, and `pnpm build`.
5. Update the relevant documentation.

## UDF compatibility changes

Do not infer an undocumented UDF rule from a single sample. Record the source editor/version when known, the observed structure, whether it was reproduced, a sanitized fixture, and the compatibility test result.

Unknown XML content should not be silently discarded. Prefer preserving it as an extension until its semantics are understood.

Never include real case files, personal data, secrets, or signed documents in issues, pull requests, CI artifacts, or fixtures.
