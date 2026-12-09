import type { CSSProperties } from "react";
import type {
  DocumentBlock,
  ImageBlock,
  PageSectionAttributes,
  ParagraphBlock,
  TableBlock,
  TextMarks,
  UdfDocument
} from "@udf-js/core";
import { pageNumberText, runsToHtml } from "@udf-js/editor-adapter";
import type { PageSlice, TableRange } from "./pagination.js";
import { sliceRuns } from "./runs.js";

interface ThumbnailProps {
  model: UdfDocument;
  pageBlocks: PageSlice[];
  pageIndex: number;
  totalPages: number;
  current: boolean;
  assetUrl: (assetId: string) => string | undefined;
  onSelect: () => void;
}

function paragraphStyle(block: ParagraphBlock): CSSProperties {
  const style: CSSProperties = {};
  if (block.alignment) style.textAlign = block.alignment;
  if (block.leftIndent !== undefined) style.marginLeft = `${block.leftIndent}pt`;
  if (block.rightIndent !== undefined) style.marginRight = `${block.rightIndent}pt`;
  if (block.firstLineIndent !== undefined) style.textIndent = `${block.firstLineIndent}pt`;
  if (block.lineSpacing !== undefined) style.lineHeight = block.lineSpacing;
  if (block.spaceBefore !== undefined) style.marginTop = `${block.spaceBefore}pt`;
  if (block.spaceAfter !== undefined) style.marginBottom = `${block.spaceAfter}pt`;
  return style;
}

function marksStyle(marks: TextMarks): CSSProperties {
  const decoration = [marks.underline ? "underline" : "", marks.strikethrough ? "line-through" : ""]
    .filter(Boolean)
    .join(" ");
  return {
    fontWeight: marks.bold ? 700 : undefined,
    fontStyle: marks.italic ? "italic" : undefined,
    textDecoration: decoration || undefined,
    fontFamily: marks.fontFamily,
    fontSize: marks.fontSize ? `${marks.fontSize}pt` : undefined,
    color: marks.color
  };
}

function StaticPageNumber({
  attributes,
  pageIndex,
  totalPages
}: {
  attributes: PageSectionAttributes;
  pageIndex: number;
  totalPages: number;
}) {
  const number = pageNumberText(attributes, pageIndex, totalPages);
  if (!number) return null;
  return (
    <div className="thumb-page-number" style={{ textAlign: number.alignment, ...marksStyle(number.marks) }}>
      {number.text}
    </div>
  );
}

function fragment(
  block: ParagraphBlock,
  range?: { start: number; end: number },
  flags?: { first: boolean; last: boolean }
): ParagraphBlock {
  if (!range) return block;
  return {
    ...block,
    runs: sliceRuns(block.runs, range.start, range.end),
    firstLineIndent: flags?.first ? block.firstLineIndent : 0,
    spaceBefore: flags?.first ? block.spaceBefore : undefined,
    spaceAfter: flags?.last ? block.spaceAfter : undefined
  };
}

function StaticParagraph({ block, listMarker }: { block: ParagraphBlock; listMarker?: string }) {
  return (
    <div className="thumb-paragraph" style={paragraphStyle(block)}>
      {listMarker && <span className="thumb-marker">{listMarker}</span>}
      <span dangerouslySetInnerHTML={{ __html: runsToHtml(block.runs) }} />
    </div>
  );
}

function StaticTable({
  block,
  range,
  assetUrl
}: {
  block: TableBlock;
  range?: TableRange;
  assetUrl: (assetId: string) => string | undefined;
}) {
  const rows = range ? block.rows.slice(range.start, range.end) : block.rows;
  const total = block.columnWidths?.reduce((sum, value) => sum + value, 0) ?? 0;
  const borderColor = block.border?.color ?? "#8a94a6";
  const borderless = block.border?.style === "none" || (block.border?.width ?? 0) <= 0;
  return (
    <table className={`thumb-table${borderless ? " is-borderless" : ""}`} style={{ borderColor }}>
      {block.columnWidths && block.columnWidths.length > 0 && total > 0 && (
        <colgroup>
          {block.columnWidths.map((width, index) => (
            <col key={index} style={{ width: `${(width / total) * 100}%` }} />
          ))}
        </colgroup>
      )}
      <tbody>
        {rows.map((row, localRowIndex) => (
          <tr key={localRowIndex} style={row.height ? { height: `${row.height}pt` } : undefined}>
            {row.cells.map((cell, cellIndex) => (
              <td
                key={cellIndex}
                colSpan={cell.colSpan}
                rowSpan={cell.rowSpan ? Math.min(cell.rowSpan, rows.length - localRowIndex) : undefined}
                style={{
                  verticalAlign: cell.verticalAlign,
                  backgroundColor: cell.backgroundColor,
                  borderColor
                }}
              >
                {cell.blocks.map((nested, nestedIndex) => (
                  <StaticBlock key={nestedIndex} block={nested} assetUrl={assetUrl} />
                ))}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function StaticImage({ block, assetUrl }: { block: ImageBlock; assetUrl: (assetId: string) => string | undefined }) {
  const source = assetUrl(block.assetId);
  if (!source) return <span className="thumb-missing">[görsel]</span>;
  return (
    <img
      className="thumb-image"
      src={source}
      alt={block.alt ?? ""}
      style={{ width: block.width ? `${block.width}pt` : undefined }}
    />
  );
}

function StaticBlock({
  block,
  tableRange,
  paragraphRange,
  paragraphFirst,
  paragraphLast,
  assetUrl,
  listMarker
}: {
  block: DocumentBlock;
  tableRange?: TableRange;
  paragraphRange?: { start: number; end: number };
  paragraphFirst?: boolean;
  paragraphLast?: boolean;
  assetUrl: (assetId: string) => string | undefined;
  listMarker?: string;
}) {
  if (block.type === "paragraph") {
    return (
      <StaticParagraph
        block={fragment(block, paragraphRange, paragraphRange ? { first: paragraphFirst ?? false, last: paragraphLast ?? false } : undefined)}
        listMarker={listMarker}
      />
    );
  }
  if (block.type === "table") return <StaticTable block={block} range={tableRange} assetUrl={assetUrl} />;
  if (block.type === "image") return <StaticImage block={block} assetUrl={assetUrl} />;
  return null;
}

function StaticSection({
  blocks,
  assetUrl
}: {
  blocks: DocumentBlock[];
  assetUrl: (assetId: string) => string | undefined;
}) {
  return blocks.map((block, index) => <StaticBlock key={index} block={block} assetUrl={assetUrl} />);
}

export function PageThumbnail({ model, pageBlocks, pageIndex, totalPages, current, assetUrl, onSelect }: ThumbnailProps) {
  const landscape = model.page.orientation === "landscape";
  const widthMm = ((landscape ? model.page.height : model.page.width) * 25.4) / 72;
  const heightMm = ((landscape ? model.page.width : model.page.height) * 25.4) / 72;
  const scale = 40 / widthMm;
  const listMarkers = new Map<number, string>();
  const counters = new Map<string, number>();
  model.blocks.forEach((block, index) => {
    if (block.type !== "paragraph") return;
    if (block.bulleted) listMarkers.set(index, "•");
    else if (block.numbered) {
      const key = String(block.listId ?? "anon");
      const next = (counters.get(key) ?? 0) + 1;
      counters.set(key, next);
      listMarkers.set(index, `${next}.`);
    }
  });
  const background = model.background;
  const backgroundAsset = background ? assetUrl(background.assetId) : undefined;

  return (
    <div
      className={`page-thumb${current ? " is-current" : ""}`}
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
      aria-label={`Sayfa ${pageIndex + 1}`}
    >
      <div className="page-thumb-frame" aria-hidden="true" style={{ width: `${widthMm * scale}mm`, height: `${heightMm * scale}mm` }}>
        <div
          className="page-thumb-page"
          style={{
            width: `${widthMm}mm`,
            minHeight: `${heightMm}mm`,
            padding: `${model.page.margins.top}pt ${model.page.margins.right}pt ${model.page.margins.bottom}pt ${model.page.margins.left}pt`,
            transform: `scale(${scale})`
          }}
        >
          {background && backgroundAsset && (
            <img
              className="page-thumb-background"
              src={backgroundAsset}
              alt=""
              style={{
                left: `${background.leftMargin ?? 0}pt`,
                top: `${background.topMargin ?? 0}pt`,
                width: `${Math.max(1, (landscape ? model.page.height : model.page.width) - (background.leftMargin ?? 0) - (background.rightMargin ?? 0))}pt`,
                height: `${Math.max(1, (landscape ? model.page.width : model.page.height) - (background.topMargin ?? 0) - (background.bottomMargin ?? 0))}pt`
              }}
            />
          )}
          {(model.header.length > 0 || Boolean(model.headerAttributes["pageNumber-spec"])) && (
            <div className="page-thumb-header">
              <StaticSection blocks={model.header} assetUrl={assetUrl} />
              <StaticPageNumber attributes={model.headerAttributes} pageIndex={pageIndex} totalPages={totalPages} />
            </div>
          )}
          <div className="page-thumb-body">
            {pageBlocks.map((slice) => (
              <StaticBlock
                key={`${slice.index}-${slice.tableRange?.start ?? 0}-${slice.paragraphRange?.start ?? 0}`}
                block={slice.block}
                tableRange={slice.tableRange}
                paragraphRange={slice.paragraphRange}
                paragraphFirst={slice.paragraphFirst}
                paragraphLast={slice.paragraphLast}
                assetUrl={assetUrl}
                listMarker={slice.paragraphFirst === false ? undefined : listMarkers.get(slice.index)}
              />
            ))}
          </div>
          {(model.footer.length > 0 || Boolean(model.footerAttributes["pageNumber-spec"])) && (
            <div className="page-thumb-footer">
              <StaticSection blocks={model.footer} assetUrl={assetUrl} />
              <StaticPageNumber attributes={model.footerAttributes} pageIndex={pageIndex} totalPages={totalPages} />
            </div>
          )}
        </div>
      </div>
      <span className="page-thumb-label">{pageIndex + 1}</span>
    </div>
  );
}
