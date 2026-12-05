import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties
} from "react";
import type {
  DocumentBlock,
  ImageBlock,
  ParagraphBlock,
  TableBlock,
  TextAlignment,
  TextMarks,
  UdfDocument
} from "@udf-js/core";

type Selection =
  | { kind: "body"; index: number }
  | { kind: "header"; index: number }
  | { kind: "footer"; index: number }
  | { kind: "cell"; tableIndex: number; row: number; cell: number; blockIndex: number }
  | { kind: "table"; tableIndex: number }
  | null;

interface EditorViewProps {
  model: UdfDocument;
  issues: string[];
  fileName: string;
  onSave: () => void;
  saving: boolean;
  saveMessage: string | null;
  saveError: string | null;
  showSave?: boolean;
}

const ZERO_WIDTH = /\u200B/gu;

function paragraphText(block: ParagraphBlock): string {
  return block.runs.map((run) => run.text).join("").replace(ZERO_WIDTH, "");
}

function firstMarks(block: ParagraphBlock): TextMarks | undefined {
  const run = block.runs.find((candidate) => candidate.type === "text");
  return run && run.type === "text" ? run.marks : undefined;
}

function marksStyle(marks: TextMarks | undefined): CSSProperties {
  if (!marks) return {};
  const decoration = [marks.underline ? "underline" : "", marks.strikethrough ? "line-through" : ""]
    .filter(Boolean)
    .join(" ");
  return {
    fontWeight: marks.bold ? 700 : undefined,
    fontStyle: marks.italic ? "italic" : undefined,
    textDecoration: decoration || undefined,
    fontFamily: marks.fontFamily,
    fontSize: marks.fontSize ? `${marks.fontSize}pt` : undefined,
    color: marks.color,
    backgroundColor: marks.background
  };
}

function paragraphStyle(block: ParagraphBlock): CSSProperties {
  const style: CSSProperties = {};
  if (block.alignment) style.textAlign = block.alignment;
  if (block.leftIndent !== undefined) style.marginLeft = `${block.leftIndent}pt`;
  if (block.rightIndent !== undefined) style.marginRight = `${block.rightIndent}pt`;
  if (block.firstLineIndent !== undefined) style.textIndent = `${block.firstLineIndent}pt`;
  if (block.lineSpacing !== undefined) style.lineHeight = 1 + block.lineSpacing;
  if (block.spaceBefore !== undefined) style.marginTop = `${block.spaceBefore}pt`;
  if (block.spaceAfter !== undefined) style.marginBottom = `${block.spaceAfter}pt`;
  return style;
}

function setParagraphText(block: ParagraphBlock, text: string): void {
  const marks = firstMarks(block);
  block.runs = [{ type: "text", text, ...(marks ? { marks: { ...marks } } : {}) }];
}

function applyMarks(block: ParagraphBlock, patch: Partial<TextMarks>): void {
  if (block.runs.length === 0) {
    block.runs = [{ type: "text", text: "", marks: { ...patch } }];
    return;
  }
  for (const run of block.runs) {
    if (run.type === "text") run.marks = { ...(run.marks ?? {}), ...patch };
  }
}

function getParagraph(model: UdfDocument, selection: Selection): ParagraphBlock | null {
  if (!selection) return null;
  if (selection.kind === "body") {
    const block = model.blocks[selection.index];
    return block?.type === "paragraph" ? block : null;
  }
  if (selection.kind === "header") {
    const block = model.header[selection.index];
    return block?.type === "paragraph" ? block : null;
  }
  if (selection.kind === "footer") {
    const block = model.footer[selection.index];
    return block?.type === "paragraph" ? block : null;
  }
  if (selection.kind === "cell") {
    const table = model.blocks[selection.tableIndex];
    if (table?.type !== "table") return null;
    const block = table.rows[selection.row]?.cells[selection.cell]?.blocks[selection.blockIndex];
    return block?.type === "paragraph" ? block : null;
  }
  return null;
}

function bytesToDataUrl(mediaType: string, data: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let index = 0; index < data.length; index += chunkSize) {
    binary += String.fromCharCode(...data.subarray(index, index + chunkSize));
  }
  return `data:${mediaType};base64,${btoa(binary)}`;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("Dosya okunamadı."));
    reader.readAsDataURL(file);
  });
}

function imageDataUrl(model: UdfDocument, assetId: string): string | undefined {
  const asset = model.assets.find((candidate) => candidate.id === assetId);
  return asset ? bytesToDataUrl(asset.mediaType, asset.data) : undefined;
}

function paginate(blocks: DocumentBlock[]): Array<Array<{ block: DocumentBlock; index: number }>> {
  const pages: Array<Array<{ block: DocumentBlock; index: number }>> = [[]];
  blocks.forEach((block, index) => {
    if (block.type === "pageBreak") pages.push([]);
    else pages[pages.length - 1]!.push({ block, index });
  });
  return pages;
}

function emptyParagraph(): ParagraphBlock {
  return { type: "paragraph", runs: [{ type: "text", text: "", marks: { fontFamily: "Times New Roman", fontSize: 11 } }] };
}

function EditableParagraph({
  block,
  selected,
  autoFocus,
  placeholder,
  onFocus,
  onText,
  onSplit
}: {
  block: ParagraphBlock;
  selected: boolean;
  autoFocus?: boolean;
  placeholder?: string;
  onFocus: () => void;
  onText: (text: string) => void;
  onSplit?: (offset: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const text = paragraphText(block);

  useEffect(() => {
    const element = ref.current;
    if (element && document.activeElement !== element && element.innerText !== text) {
      element.innerText = text;
    }
  }, [text]);

  useEffect(() => {
    if (!autoFocus || !ref.current) return;
    const element = ref.current;
    element.focus();
    const range = window.document.createRange();
    range.selectNodeContents(element);
    range.collapse(true);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }, [autoFocus]);

  return (
    <div
      ref={ref}
      className={`editable-paragraph${selected ? " is-selected" : ""}${placeholder ? " show-placeholder" : ""}`}
      style={{ ...marksStyle(firstMarks(block)), ...paragraphStyle(block) }}
      contentEditable
      suppressContentEditableWarning
      spellCheck
      data-placeholder={placeholder ?? "Metin girin…"}
      onFocus={onFocus}
      onInput={(event) => onText(event.currentTarget.innerText.replace(/\r?\n/gu, " "))}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || event.shiftKey || !onSplit) return;
        event.preventDefault();
        const selection = window.getSelection();
        if (!selection || selection.rangeCount === 0) return;
        const range = selection.getRangeAt(0);
        const before = window.document.createRange();
        before.selectNodeContents(event.currentTarget);
        before.setEnd(range.startContainer, range.startOffset);
        onSplit(before.toString().length);
      }}
    />
  );
}

export default function EditorView({
  model,
  issues,
  fileName,
  onSave,
  saving,
  saveMessage,
  saveError,
  showSave = true
}: EditorViewProps) {
  const [, setRevision] = useState(0);
  const [selection, setSelection] = useState<Selection>(null);
  const [autoFocusIndex, setAutoFocusIndex] = useState<number | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [fitMode, setFitMode] = useState(true);
  const imageInput = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const bump = () => setRevision((value) => value + 1);

  useEffect(() => {
    setSelection(null);
    setAutoFocusIndex(null);
  }, [model]);

  const selectedParagraph = getParagraph(model, selection);
  const selectedMarks = selectedParagraph ? firstMarks(selectedParagraph) : undefined;
  const selectedAlignment = selectedParagraph?.alignment ?? "left";
  const selectedTableIndex =
    selection?.kind === "cell" ? selection.tableIndex : selection?.kind === "table" ? selection.tableIndex : null;

  function updateSelectedParagraph(mutate: (block: ParagraphBlock) => void) {
    if (!selectedParagraph) return;
    mutate(selectedParagraph);
    bump();
  }

  function insertBodyBlock(block: DocumentBlock, afterIndex?: number) {
    const index = afterIndex ?? (selection?.kind === "body" ? selection.index + 1 : model.blocks.length);
    model.blocks.splice(Math.max(0, Math.min(index, model.blocks.length)), 0, block);
    bump();
  }

  function splitBodyParagraph(index: number, offset: number) {
    const block = model.blocks[index];
    if (block?.type !== "paragraph") return;
    const text = paragraphText(block);
    const marks = firstMarks(block);
    setParagraphText(block, text.slice(0, offset));
    const next: ParagraphBlock = {
      type: "paragraph",
      alignment: block.alignment,
      runs: [{ type: "text", text: text.slice(offset), ...(marks ? { marks: { ...marks } } : {}) }]
    };
    model.blocks.splice(index + 1, 0, next);
    setSelection({ kind: "body", index: index + 1 });
    setAutoFocusIndex(index + 1);
    bump();
  }

  function addParagraph() {
    const paragraph = emptyParagraph();
    if (selection?.kind === "cell") {
      const table = model.blocks[selection.tableIndex];
      if (table?.type === "table") {
        table.rows[selection.row]?.cells[selection.cell]?.blocks.splice(selection.blockIndex + 1, 0, paragraph);
        bump();
        return;
      }
    }
    if (selection?.kind === "header") {
      model.header.splice(selection.index + 1, 0, paragraph);
      bump();
      return;
    }
    if (selection?.kind === "footer") {
      model.footer.splice(selection.index + 1, 0, paragraph);
      bump();
      return;
    }
    insertBodyBlock(paragraph);
  }

  function addPageBreak() {
    insertBodyBlock({ type: "pageBreak" });
  }

  function insertTable() {
    const table: TableBlock = {
      type: "table",
      columnWidths: [160, 160],
      border: { width: 0.5, style: "solid", color: "#4a5568", edges: ["top", "right", "bottom", "left"] },
      rows: [
        { cells: [{ blocks: [emptyParagraph()] }, { blocks: [emptyParagraph()] }] },
        { cells: [{ blocks: [emptyParagraph()] }, { blocks: [emptyParagraph()] }] }
      ]
    };
    insertBodyBlock(table);
  }

  function moveBlock(direction: -1 | 1) {
    if (selection?.kind !== "body") return;
    const index = selection.index;
    const target = index + direction;
    if (target < 0 || target >= model.blocks.length) return;
    const [block] = model.blocks.splice(index, 1);
    model.blocks.splice(target, 0, block!);
    setSelection({ kind: "body", index: target });
    bump();
  }

  function deleteBlock() {
    if (selection?.kind === "body") {
      model.blocks.splice(selection.index, 1);
      setSelection(null);
      bump();
      return;
    }
    if (selection?.kind === "cell") {
      const table = model.blocks[selection.tableIndex];
      if (table?.type !== "table") return;
      const cell = table.rows[selection.row]?.cells[selection.cell];
      if (!cell) return;
      cell.blocks.splice(selection.blockIndex, 1);
      if (cell.blocks.length === 0) cell.blocks.push(emptyParagraph());
      setSelection({ kind: "table", tableIndex: selection.tableIndex });
      bump();
      return;
    }
    if (selection?.kind === "table") {
      model.blocks.splice(selection.tableIndex, 1);
      setSelection(null);
      bump();
    }
  }

  function tableAt(): TableBlock | null {
    if (selectedTableIndex === null) return null;
    const block = model.blocks[selectedTableIndex];
    return block?.type === "table" ? block : null;
  }

  function addTableRow() {
    const table = tableAt();
    if (!table || selection?.kind !== "cell") return;
    const template = table.rows[selection.row];
    if (!template) return;
    table.rows.splice(selection.row + 1, 0, {
      cells: template.cells.map(() => ({ blocks: [emptyParagraph()] }))
    });
    bump();
  }

  function removeTableRow() {
    const table = tableAt();
    if (!table || selection?.kind !== "cell" || table.rows.length <= 1) return;
    table.rows.splice(selection.row, 1);
    setSelection({ kind: "table", tableIndex: selection.tableIndex });
    bump();
  }

  function addTableColumn() {
    const table = tableAt();
    if (!table || selection?.kind !== "cell") return;
    for (const row of table.rows) {
      row.cells.splice(selection.cell + 1, 0, { blocks: [emptyParagraph()] });
    }
    if (table.columnWidths) {
      const width = table.columnWidths[selection.cell] ?? 140;
      table.columnWidths.splice(selection.cell + 1, 0, width);
    }
    bump();
  }

  function removeTableColumn() {
    const table = tableAt();
    if (!table || selection?.kind !== "cell") return;
    if ((table.rows[0]?.cells.length ?? 0) <= 1) return;
    for (const row of table.rows) row.cells.splice(selection.cell, 1);
    table.columnWidths?.splice(selection.cell, 1);
    setSelection({ kind: "table", tableIndex: selection.tableIndex });
    bump();
  }

  async function insertImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    setLocalError(null);
    if (!["image/png", "image/jpeg", "image/gif"].includes(file.type)) {
      setLocalError("Yalnızca PNG, JPEG veya GIF görselleri eklenebilir.");
      return;
    }
    try {
      const dataUrl = await fileToDataUrl(file);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const probe = new Image();
      probe.src = dataUrl;
      await probe.decode();

      let cellWidth: number | undefined;
      if (selection?.kind === "cell") {
        const table = model.blocks[selection.tableIndex];
        if (table?.type === "table") {
          const landscape = model.page.orientation === "landscape";
          const pageWidthPt = landscape ? model.page.height : model.page.width;
          const contentWidthPt = pageWidthPt - model.page.margins.left - model.page.margins.right;
          const totalDeclared = table.columnWidths?.reduce((sum, width) => sum + width, 0) ?? 0;
          const declared = table.columnWidths?.[selection.cell];
          if (declared !== undefined && totalDeclared > 0) {
            // The page renderer scales wide tables down to the page width.
            cellWidth = totalDeclared > contentWidthPt
              ? (declared / totalDeclared) * contentWidthPt
              : declared;
          } else {
            const columns = table.rows[0]?.cells.length ?? 1;
            cellWidth = contentWidthPt / columns;
          }
        }
      }
      const maxWidth = cellWidth ? Math.max(24, Math.min(320, cellWidth - 10)) : 320;
      const scale = Math.min(1, maxWidth / probe.naturalWidth);
      const id = `img-${Date.now()}-${Math.round(Math.random() * 1e4)}`;
      model.assets.push({ id, mediaType: file.type, data: bytes, fileName: file.name });
      const block: ImageBlock = {
        type: "image",
        assetId: id,
        alt: file.name,
        width: Math.round(probe.naturalWidth * scale),
        height: Math.round(probe.naturalHeight * scale)
      };

      if (selection?.kind === "cell") {
        const table = model.blocks[selection.tableIndex];
        const cell = table?.type === "table"
          ? table.rows[selection.row]?.cells[selection.cell]
          : undefined;
        if (cell) {
          const insertAt = selection.blockIndex + 1;
          cell.blocks.splice(insertAt, 0, block);
          setSelection({ kind: "cell", tableIndex: selection.tableIndex, row: selection.row, cell: selection.cell, blockIndex: insertAt });
          bump();
          return;
        }
      }

      insertBodyBlock(block);
    } catch (cause) {
      setLocalError(cause instanceof Error ? cause.message : "Görsel eklenemedi.");
    }
  }

  const page = model.page;
  const landscape = page.orientation === "landscape";
  const widthPt = landscape ? page.height : page.width;
  const heightPt = landscape ? page.width : page.height;
  const widthMm = (widthPt * 25.4) / 72;
  const heightMm = (heightPt * 25.4) / 72;

  useEffect(() => {
    if (!fitMode) return;
    const element = canvasRef.current;
    if (!element) return;
    const update = () => {
      const availableWidth = element.clientWidth - 48;
      const availableHeight = element.clientHeight - 48;
      const pageWidthPx = (widthMm * 96) / 25.4;
      const pageHeightPx = (heightMm * 96) / 25.4;
      const fitted = Math.min(availableWidth / pageWidthPx, availableHeight / pageHeightPx);
      setZoom(Math.min(1, Math.max(0.3, fitted)));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [fitMode, widthMm]);

  const defaultStyle = model.styles.find((style) => style.name === "hvl-default") ?? model.styles.find((style) => style.name === "default");
  const pages = paginate(model.blocks);

  const pageContentWidthPt = widthPt - page.margins.left - page.margins.right;
  const selectedImage = (() => {
    if (selection?.kind === "body") {
      const block = model.blocks[selection.index];
      if (block?.type === "image") return { block, maxWidth: pageContentWidthPt };
    }
    if (selection?.kind === "cell") {
      const table = model.blocks[selection.tableIndex];
      if (table?.type === "table") {
        const block = table.rows[selection.row]?.cells[selection.cell]?.blocks[selection.blockIndex];
        if (block?.type === "image") {
          const total = table.columnWidths?.reduce((sum, value) => sum + value, 0) ?? 0;
          const declared = table.columnWidths?.[selection.cell];
          const effective = declared !== undefined && total > 0
            ? (total > pageContentWidthPt ? (declared / total) * pageContentWidthPt : declared)
            : pageContentWidthPt / (table.rows[0]?.cells.length ?? 1);
          return { block, maxWidth: Math.max(32, effective - 8) };
        }
      }
    }
    return null;
  })();

  function resizeSelectedImage(width: number) {
    if (!selectedImage) return;
    const ratio = selectedImage.block.width && selectedImage.block.height
      ? selectedImage.block.height / selectedImage.block.width
      : 1;
    const next = Math.max(16, Math.min(Math.round(selectedImage.maxWidth), Math.round(width)));
    selectedImage.block.width = next;
    selectedImage.block.height = Math.round(next * ratio);
    bump();
  }

  function renderSectionBlocks(blocks: DocumentBlock[], kind: "header" | "footer") {
    return blocks.map((block, index) => {
      if (block.type === "paragraph") {
        return (
          <EditableParagraph
            key={`${kind}-${index}`}
            block={block}
            selected={selection?.kind === kind && selection.index === index}
            onFocus={() => setSelection({ kind, index })}
            onText={(text) => { setParagraphText(block, text); }}
          />
        );
      }
      if (block.type === "image") {
        return (
          <div className={`editor-image-block ${kind}`} key={`${kind}-${index}`}>
            {imageDataUrl(model, block.assetId)
              ? <img src={imageDataUrl(model, block.assetId)} alt={block.alt ?? ""} style={{ width: block.width ? `${block.width}pt` : undefined, maxWidth: "100%", height: "auto" }} />
              : <span className="editor-image-missing">Görsel bulunamadı</span>}
          </div>
        );
      }
      return null;
    });
  }

  function renderBodyBlock(block: DocumentBlock, index: number) {
    if (block.type === "paragraph") {
      return (
        <EditableParagraph
          key={`body-${index}`}
          block={block}
          selected={selection?.kind === "body" && selection.index === index}
          autoFocus={autoFocusIndex === index}
          placeholder={
            model.blocks.length === 1 && paragraphText(block).trim() === ""
              ? "Metni yazmak için tıklayın…"
              : undefined
          }
          onFocus={() => setSelection({ kind: "body", index })}
          onText={(text) => { setParagraphText(block, text); }}
          onSplit={(offset) => splitBodyParagraph(index, offset)}
        />
      );
    }
    if (block.type === "image") {
      return (
        <div
          key={`body-${index}`}
          className={`editor-image-block${selection?.kind === "body" && selection.index === index ? " is-selected" : ""}`}
          onClick={() => setSelection({ kind: "body", index })}
        >
          {imageDataUrl(model, block.assetId)
            ? <img src={imageDataUrl(model, block.assetId)} alt={block.alt ?? ""} style={{ width: block.width ? `${block.width}pt` : undefined, maxWidth: "100%", height: "auto" }} />
            : <span className="editor-image-missing">Görsel bulunamadı</span>}
        </div>
      );
    }
    if (block.type === "table") {
      const totalWidth = block.columnWidths?.reduce((sum, width) => sum + width, 0) ?? 0;
      return (
        <div
          key={`body-${index}`}
          className={`editor-table-wrap${selectedTableIndex === index ? " is-selected" : ""}`}
        >
          {selectedTableIndex === index && (
            <div className="editor-table-tools">
              <button type="button" onClick={addTableRow}>+ Satır</button>
              <button type="button" onClick={removeTableRow} disabled={block.rows.length <= 1}>− Satır</button>
              <button type="button" onClick={addTableColumn}>+ Sütun</button>
              <button type="button" onClick={removeTableColumn} disabled={(block.rows[0]?.cells.length ?? 0) <= 1}>− Sütun</button>
              <button type="button" className="danger" onClick={deleteBlock}>Tabloyu sil</button>
            </div>
          )}
          <table className="editor-table">
            {block.columnWidths && block.columnWidths.length > 0 && totalWidth > 0 && (
              <colgroup>
                {block.columnWidths.map((width, columnIndex) => (
                  <col key={columnIndex} style={{ width: `${(width / totalWidth) * 100}%` }} />
                ))}
              </colgroup>
            )}
            <tbody>
              {block.rows.map((row, rowIndex) => (
                <tr key={rowIndex} style={row.height ? { height: `${row.height}pt` } : undefined}>
                  {row.cells.map((cell, cellIndex) => (
                    <td
                      key={cellIndex}
                      colSpan={cell.colSpan}
                      rowSpan={cell.rowSpan}
                      style={{
                        verticalAlign: cell.verticalAlign,
                        backgroundColor: cell.backgroundColor
                      }}
                      onClick={() => setSelection({ kind: "cell", tableIndex: index, row: rowIndex, cell: cellIndex, blockIndex: 0 })}
                    >
                      {cell.blocks.map((cellBlock, cellBlockIndex) => {
                        const cellSelected =
                          selection?.kind === "cell" &&
                          selection.tableIndex === index &&
                          selection.row === rowIndex &&
                          selection.cell === cellIndex &&
                          selection.blockIndex === cellBlockIndex;
                        if (cellBlock.type === "paragraph") {
                          return (
                            <EditableParagraph
                              key={cellBlockIndex}
                              block={cellBlock}
                              selected={cellSelected}
                              onFocus={() => setSelection({ kind: "cell", tableIndex: index, row: rowIndex, cell: cellIndex, blockIndex: cellBlockIndex })}
                              onText={(text) => { setParagraphText(cellBlock, text); }}
                            />
                          );
                        }
                        if (cellBlock.type === "image") {
                          const source = imageDataUrl(model, cellBlock.assetId);
                          return (
                            <div
                              key={cellBlockIndex}
                              className={`editor-image-block in-cell${cellSelected ? " is-selected" : ""}`}
                              onClick={(event) => {
                                event.stopPropagation();
                                setSelection({ kind: "cell", tableIndex: index, row: rowIndex, cell: cellIndex, blockIndex: cellBlockIndex });
                              }}
                            >
                              {source
                                ? <img src={source} alt={cellBlock.alt ?? ""} style={{ maxWidth: "100%", height: "auto" }} />
                                : <span className="editor-image-missing">Görsel bulunamadı</span>}
                            </div>
                          );
                        }
                        return null;
                      })}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    return null;
  }

  return (
    <div className="editor-view">
      <div className="editor-toolbar" role="toolbar" aria-label="Biçimlendirme araç çubuğu">
        <div className="toolbar-group">
          <button type="button" className={`tool${selectedMarks?.bold ? " is-active" : ""}`} title="Kalın" disabled={!selectedParagraph} onClick={() => updateSelectedParagraph((block) => applyMarks(block, { bold: !firstMarks(block)?.bold }))}><strong>B</strong></button>
          <button type="button" className={`tool${selectedMarks?.italic ? " is-active" : ""}`} title="İtalik" disabled={!selectedParagraph} onClick={() => updateSelectedParagraph((block) => applyMarks(block, { italic: !firstMarks(block)?.italic }))}><em>I</em></button>
          <button type="button" className={`tool${selectedMarks?.underline ? " is-active" : ""}`} title="Altı çizili" disabled={!selectedParagraph} onClick={() => updateSelectedParagraph((block) => applyMarks(block, { underline: !firstMarks(block)?.underline }))}><u>U</u></button>
          <button type="button" className={`tool${selectedMarks?.strikethrough ? " is-active" : ""}`} title="Üstü çizili" disabled={!selectedParagraph} onClick={() => updateSelectedParagraph((block) => applyMarks(block, { strikethrough: !firstMarks(block)?.strikethrough }))}><s>S</s></button>
        </div>

        <div className="toolbar-group">
          <select
            className="tool-select"
            aria-label="Yazı tipi"
            value={selectedMarks?.fontFamily ?? "Times New Roman"}
            disabled={!selectedParagraph}
            onChange={(event) => updateSelectedParagraph((block) => applyMarks(block, { fontFamily: event.currentTarget.value }))}
          >
            {["Times New Roman", "Arial", "Calibri", "Georgia", "Courier New", "Verdana"].map((family) => (
              <option key={family} value={family}>{family}</option>
            ))}
          </select>
          <select
            className="tool-select tool-size"
            aria-label="Yazı boyutu"
            value={selectedMarks?.fontSize ?? 11}
            disabled={!selectedParagraph}
            onChange={(event) => updateSelectedParagraph((block) => applyMarks(block, { fontSize: Number(event.currentTarget.value) }))}
          >
            {[8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 24].map((size) => (
              <option key={size} value={size}>{size}</option>
            ))}
          </select>
          <input
            className="tool-color"
            type="color"
            aria-label="Yazı rengi"
            title="Yazı rengi"
            value={selectedMarks?.color ?? "#1f2937"}
            disabled={!selectedParagraph}
            onChange={(event) => updateSelectedParagraph((block) => applyMarks(block, { color: event.currentTarget.value }))}
          />
        </div>

        <div className="toolbar-group">
          {(["left", "center", "right", "justify"] as TextAlignment[]).map((alignment) => (
            <button
              key={alignment}
              type="button"
              className={`tool${selectedAlignment === alignment ? " is-active" : ""}`}
              title={{ left: "Sola hizala", center: "Ortala", right: "Sağa hizala", justify: "İki yana yasla" }[alignment]}
              disabled={!selectedParagraph}
              onClick={() => updateSelectedParagraph((block) => { block.alignment = alignment; })}
            >
              {{ left: "⬅", center: "↔", right: "➡", justify: "☰" }[alignment]}
            </button>
          ))}
        </div>

        {selectedImage && (
          <div className="toolbar-group image-size-group">
            <span className="tool-label">Görsel</span>
            <input
              className="image-size-range"
              type="range"
              min={16}
              max={Math.round(Math.max(32, selectedImage.maxWidth))}
              value={Math.round(selectedImage.block.width ?? Math.min(100, selectedImage.maxWidth))}
              onChange={(event) => resizeSelectedImage(Number(event.currentTarget.value))}
              aria-label="Görsel genişliği"
            />
            <span className="zoom-label">{Math.round(selectedImage.block.width ?? 0)} pt</span>
          </div>
        )}

        <div className="toolbar-group">
          <button type="button" className="tool tool-wide" onClick={() => imageInput.current?.click()}>Görsel ekle</button>
          <button type="button" className="tool tool-wide" onClick={insertTable}>Tablo ekle</button>
          <button type="button" className="tool tool-wide" onClick={addParagraph}>Paragraf</button>
          <button type="button" className="tool tool-wide" onClick={addPageBreak}>Sayfa sonu</button>
        </div>

        <div className="toolbar-group">
          <button type="button" className="tool" title="Yukarı taşı" disabled={selection?.kind !== "body"} onClick={() => moveBlock(-1)}>↑</button>
          <button type="button" className="tool" title="Aşağı taşı" disabled={selection?.kind !== "body"} onClick={() => moveBlock(1)}>↓</button>
          <button type="button" className="tool tool-danger" title="Seçili bloğu sil" disabled={!selection || selection.kind === "header" || selection.kind === "footer"} onClick={deleteBlock}>Sil</button>
        </div>

        <div className="toolbar-group">
          <button type="button" className="tool tool-wide" title="Sayfayı ekrana sığdır" onClick={() => setFitMode(true)}>Sığdır</button>
          <button type="button" className="tool" title="Yakınlaştır" onClick={() => { setFitMode(false); setZoom((value) => Math.min(2, value + 0.1)); }}>+</button>
          <button type="button" className="tool" title="Uzaklaştır" onClick={() => { setFitMode(false); setZoom((value) => Math.max(0.3, value - 0.1)); }}>−</button>
          <span className="zoom-label">{Math.round(zoom * 100)}%</span>
        </div>

        <div className="toolbar-spacer" />
        {showSave && (
          <button type="button" className="button button-primary" onClick={onSave} disabled={saving}>
            {saving ? "Kaydediliyor…" : "UDF olarak indir"}
          </button>
        )}
        <input ref={imageInput} type="file" accept="image/png,image/jpeg,image/gif" hidden onChange={insertImage} />
      </div>

      {(localError || saveError || saveMessage) && (
        <div className="editor-toast" role="status">
          {localError && <p className="message message-error">{localError}</p>}
          {saveError && <p className="message message-error">{saveError}</p>}
          {saveMessage && <p className="message">{saveMessage}</p>}
        </div>
      )}

      <div className="editor-canvas" ref={canvasRef}>
        {pages.map((pageBlocks, pageIndex) => (
          <article
            className="editor-page"
            key={`page-${pageIndex}`}
            style={{
              width: `${widthMm}mm`,
              minHeight: `${heightMm}mm`,
              padding: `${page.margins.top}pt ${page.margins.right}pt ${page.margins.bottom}pt ${page.margins.left}pt`,
              fontFamily: defaultStyle?.fontFamily ?? "Times New Roman",
              fontSize: defaultStyle?.fontSize ? `${defaultStyle.fontSize}pt` : "11pt",
              zoom
            }}
          >
            <header className="editor-page-header">{renderSectionBlocks(model.header, "header")}</header>
            <div className="editor-page-body">
              {pageBlocks.length > 0
                ? pageBlocks.map(({ block, index }) => renderBodyBlock(block, index))
                : <p className="editor-page-empty">Bu sayfa boş. Paragraf veya görsel ekleyin.</p>}
            </div>
            <footer className="editor-page-footer">{renderSectionBlocks(model.footer, "footer")}</footer>
            <span className="editor-page-index">Sayfa {pageIndex + 1} / {pages.length}</span>
          </article>
        ))}
      </div>
      <div className="editor-statusbar">
        <span>UDF {model.formatId} · {fileName}</span>
        <span>{pages.length} sayfa</span>
        <span>{Math.round(zoom * 100)}%</span>
        {issues.length > 0 && (
          <details className="status-warnings">
            <summary>{issues.length} uyarı</summary>
            <ul>{issues.slice(0, 30).map((issue, index) => <li key={index}>{issue}</li>)}</ul>
          </details>
        )}
        <span className="statusbar-spacer" />
        <span className="statusbar-hint">Metni sayfada düzenleyin · Enter yeni paragraf</span>
        <span>Yerel · tarayıcıda</span>
      </div>
    </div>
  );
}
