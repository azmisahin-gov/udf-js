# Supplied sample inventory

The ten user-supplied files were inspected locally on 2026-11-30. Raw files and their document text are not stored in this repository. The inventory uses neutral labels and structural counts only.

| Sample | Observed content | XML / structure summary |
|---|---|---|
| 01 — Basic text | 29 text-pool characters | 1 paragraph, 1 text range |
| 02 — Fonts | 587 characters | 15 paragraphs, 17 text ranges; bold, italic, underline, font family, size |
| 03 — Table and image | 433 characters | 2 tables (10 × 8 and 1 × 8), 1 image, 98 text ranges plus image range |
| 04 — Header/footer | 7 characters | 1 header, 1 footer, 3 paragraphs |
| 05 — Mixed features | 3,254 characters | 160 paragraphs, 1 table (10 × 8), 1 image, 1 header, 1 footer; lists and paragraph formatting |
| 06 — Official-form-type example | 900 characters | 50 paragraphs, 60 text ranges |
| 07 — Expert-report-shaped example | 21,782 characters | 725 paragraphs, 19 tables, 139 rows, 588 cells, 2 page-break nodes |
| 08 — Extension-request example | 515 characters | 16 paragraphs, 26 content ranges, 1 space node |
| 09 — Notification-request example | 1,227 characters | 33 paragraphs, 58 text ranges |
| 10 — Settlement-offer-form example | 4,436 characters | 69 paragraphs, 8 tables, 21 rows, 27 cells, nested table content, 1 footer; optional documentproperties.xml |

All ten inspected archives used ZIP Deflate entries and contained `content.xml`. One also contained `documentproperties.xml`.

## Notes

- Counts are XML node counts from these specific samples, not limits or requirements.
- The expert-report-shaped sample has gaps between some referenced text ranges; offsets must not be implemented under a “ranges always cover the whole text pool” assumption.
- The settlement-offer-form sample includes an identifying metadata key in `documentproperties.xml`. Its value was not copied into this inventory.
- Several files are public-form examples, but their original bytes are deliberately not committed. New fixtures should be synthetic or fully sanitized and should not carry personal or internal UYAP metadata.
