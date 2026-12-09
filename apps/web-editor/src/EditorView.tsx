import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type SyntheticEvent
} from "react";
import type {
  DocumentBlock,
  ImageBlock,
  PageSectionAttributes,
  ParagraphBlock,
  ParagraphRun,
  TableBlock,
  TableCell,
  TextAlignment,
  TextMarks,
  UdfDocument
} from "@udf-js/core";
import type { PdfPagePlan } from "@udf-js/pdf";
import {
  clearTableCell,
  createEditorHistory,
  insertTableColumn,
  insertTableRow,
  mergeTableCellRight,
  pageNumberText,
  removePageNumberAttributes,
  removeTableColumn,
  removeTableRow,
  replaceInRuns,
  resizeImageWidth,
  runsToHtml,
  splitRuns,
  splitTableCell,
  type EditorHistory
} from "@udf-js/editor-adapter";
import { parseRunsFromElement } from "./rich-text-dom.js";
import { sliceRuns, spliceRuns } from "./runs.js";
import PageNumberPanel from "./PageNumberPanel.js";
import PageSettingsPanel, { type PageSettingsPatch } from "./PageSettingsPanel.js";
import { PageThumbnail } from "./PageThumbnail.js";
import { paginateBlocks, pageContentHeight, paragraphTextLength, type TableRange } from "./pagination.js";

type Selection =
  | { kind: "body"; index: number }
  | { kind: "header"; index: number }
  | { kind: "footer"; index: number }
  | { kind: "cell"; tableIndex: number; row: number; cell: number; blockIndex: number }
  | { kind: "table"; tableIndex: number }
  | null;

type InlineCommand =
  | "bold"
  | "italic"
  | "underline"
  | "strikeThrough"
  | "superscript"
  | "subscript"
  | "removeFormat";

export type DraftStatus = "off" | "saved" | "too-large" | "error";

const ZOOM_KEY = "udf-js:zoom";
const ZOOM_FIT_KEY = "udf-js:zoom:fit";

/** Kullanıcının yakınlaştırma tercihi tarayıcıda hatırlanır (25%–200%). */
function readStoredZoom(): number {
  try {
    const value = Number(window.localStorage.getItem(ZOOM_KEY));
    return Number.isFinite(value) && value >= 0.25 && value <= 2 ? value : 1;
  } catch {
    return 1;
  }
}

/** Varsayılan: sayfa genişliğine sığdır — metin okunur boyutta başlar. */
function readStoredFitMode(): "page" | "width" | "none" {
  try {
    const value = window.localStorage.getItem(ZOOM_FIT_KEY);
    return value === "page" || value === "width" || value === "none" ? value : "width";
  } catch {
    return "width";
  }
}

interface EditorViewProps {
  model: UdfDocument;
  issues: string[];
  fileName: string;
  onSave: () => void;
  saving: boolean;
  saveMessage: string | null;
  saveError: string | null;
  showSave?: boolean;
  /** Called after any model mutation so the host can autosave. */
  onChange?: () => void;
  draftStatus?: DraftStatus;
  /** Host-provided ref receiving the current page plan for PDF export. */
  pdfPlanRef?: { current: PdfPagePlan[] | null };
}

const ZERO_WIDTH = /\u200B/gu;
const MM_TO_PT = 72 / 25.4;

function paragraphText(block: ParagraphBlock): string {
  return block.runs.map((run) => run.text).join("").replace(ZERO_WIDTH, "").replace(/\r?\n+$/u, "");
}

function firstMarks(block: ParagraphBlock): TextMarks | undefined {
  const run = block.runs.find((candidate) => candidate.type === "text");
  return run && run.type === "text" ? run.marks : undefined;
}

function forEachParagraph(blocks: DocumentBlock[], visit: (block: ParagraphBlock) => void): void {
  for (const block of blocks) {
    if (block.type === "paragraph") visit(block);
    else if (block.type === "table") {
      for (const row of block.rows) for (const cell of row.cells) forEachParagraph(cell.blocks, visit);
    }
  }
}

function countDocumentText(blocks: DocumentBlock[]): { words: number; characters: number } {
  const texts: string[] = [];
  let characters = 0;
  const visit = (block: DocumentBlock): void => {
    if (block.type === "paragraph") {
      const text = paragraphText(block);
      characters += text.length;
      texts.push(text);
    } else if (block.type === "table") {
      for (const row of block.rows) for (const cell of row.cells) cell.blocks.forEach(visit);
    }
  };
  blocks.forEach(visit);
  const words = texts.join(" ").trim().split(/\s+/u).filter(Boolean).length;
  return { words, characters };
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
  if (block.lineSpacing !== undefined) style.lineHeight = block.lineSpacing;
  if (block.spaceBefore !== undefined) style.marginTop = `${block.spaceBefore}pt`;
  if (block.spaceAfter !== undefined) style.marginBottom = `${block.spaceAfter}pt`;
  return style;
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

function emptyParagraph(): ParagraphBlock {
  return { type: "paragraph", runs: [{ type: "text", text: "", marks: { fontFamily: "Times New Roman", fontSize: 11 } }] };
}

function emptyTableCell(): TableCell {
  return { blocks: [emptyParagraph()] };
}

function selectionKey(selection: Selection): string | null {
  if (!selection) return null;
  switch (selection.kind) {
    case "body": return `body:${selection.index}`;
    case "header": return `header:${selection.index}`;
    case "footer": return `footer:${selection.index}`;
    case "cell": return `cell:${selection.tableIndex}:${selection.row}:${selection.cell}:${selection.blockIndex}`;
    case "table": return `table:${selection.tableIndex}`;
  }
}

function EditableParagraph({
  block,
  selected,
  autoFocus,
  placeholder,
  listMarker,
  onFocus,
  onBlur,
  onRuns,
  onSplit,
  onAutoFocused,
  blockRef,
  textAlignLast
}: {
  block: ParagraphBlock;
  selected: boolean;
  autoFocus?: boolean;
  placeholder?: string;
  listMarker?: string;
  onFocus: () => void;
  onBlur?: () => void;
  onRuns: (runs: ParagraphRun[]) => void;
  onSplit?: (offset: number) => void;
  onAutoFocused?: () => void;
  blockRef?: (element: HTMLDivElement | null) => void;
  textAlignLast?: "justify";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const onAutoFocusedRef = useRef(onAutoFocused);
  onAutoFocusedRef.current = onAutoFocused;
  const html = runsToHtml(block.runs);
  // Uniform paragraphs keep their marks on the container so newly typed text
  // inherits them; mixed paragraphs rely on per-run spans.
  const uniformMarks = block.runs.length <= 1 ? firstMarks(block) : undefined;

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (document.activeElement === element) return;
    if (element.innerHTML !== html) element.innerHTML = html;
  }, [html]);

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
    onAutoFocusedRef.current?.();
  }, [autoFocus]);

  const paragraphNode = (
    <div
      ref={(element) => {
        ref.current = element;
        blockRef?.(element);
      }}
      className={`editable-paragraph${selected ? " is-selected" : ""}${placeholder ? " show-placeholder" : ""}`}
      style={{ ...marksStyle(uniformMarks), ...paragraphStyle(block), ...(textAlignLast ? { textAlignLast } : {}) }}
      contentEditable
      suppressContentEditableWarning
      spellCheck
      data-placeholder={placeholder ?? "Metin girin…"}
      onFocus={onFocus}
      onBlur={onBlur}
      onInput={(event) => onRuns(parseRunsFromElement(event.currentTarget))}
      onPaste={(event) => {
        // Plain text only: pasted HTML could inject scripts or unsupported markup.
        event.preventDefault();
        const text = event.clipboardData.getData("text/plain").replace(/\r?\n/gu, " ");
        document.execCommand("insertText", false, text);
      }}
      onKeyDown={(event) => {
        if (event.key === "Tab" && !event.shiftKey) {
          event.preventDefault();
          const inserted = window.document.execCommand(
            "insertHTML",
            false,
            '<span class="udf-tab" style="white-space:pre">\t</span>'
          );
          if (!inserted) window.document.execCommand("insertText", false, "\t");
          onRuns(parseRunsFromElement(event.currentTarget));
          return;
        }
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

  if (!listMarker) return paragraphNode;
  return (
    <div className="editable-list-row">
      <span className="editable-list-marker" aria-hidden="true">{listMarker}</span>
      {paragraphNode}
    </div>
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
  showSave = true,
  onChange,
  draftStatus = "off",
  pdfPlanRef
}: EditorViewProps) {
  const [revision, setRevision] = useState(0);
  const [statsVersion, setStatsVersion] = useState(0);
  const [documentEpoch, setDocumentEpoch] = useState(0);
  const [selection, setSelection] = useState<Selection>(null);
  const [pageNumberTarget, setPageNumberTarget] = useState<"header" | "footer">("footer");
  const [autoFocusIndex, setAutoFocusIndex] = useState<number | null>(null);
  const [focusRequest, setFocusRequest] = useState<{
    kind: "header" | "footer" | "cell";
    index?: number;
    tableIndex?: number;
    row?: number;
    cell?: number;
    blockIndex?: number;
  } | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(readStoredZoom);
  const [fitMode, setFitMode] = useState<"page" | "width" | "none">(readStoredFitMode);
  const [historyState, setHistoryState] = useState({ canUndo: false, canRedo: false });
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [replaceQuery, setReplaceQuery] = useState("");
  const [findResult, setFindResult] = useState<number | null>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<Array<HTMLElement | null>>([]);
  const blockRefs = useRef<Array<HTMLDivElement | null>>([]);
  const rowRefs = useRef<Map<number, Map<number, HTMLTableRowElement>>>(new Map());
  const measuredBlocks = useRef<Map<number, number>>(new Map());
  const measuredRows = useRef<Map<number, Map<number, number>>>(new Map());
  const [measureVersion, setMeasureVersion] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [thumbnailsOpen, setThumbnailsOpen] = useState(
    () => typeof window !== "undefined" && window.innerWidth >= 1100
  );
  const [fontsReady, setFontsReady] = useState(false);
  const historyRef = useRef<EditorHistory<UdfDocument> | null>(null);
  if (!historyRef.current) historyRef.current = createEditorHistory<UdfDocument>();
  const statsTimer = useRef<number | null>(null);
  const history = historyRef.current;
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  const inlineFormatRef = useRef<(command: InlineCommand) => void>(() => {});
  useEffect(() => { onChangeRef.current = onChange; }, [onChange]);
  useEffect(() => { onSaveRef.current = onSave; }, [onSave]);

  useEffect(() => {
    if (typeof document === "undefined" || !document.fonts) {
      setFontsReady(true);
      return;
    }
    let cancelled = false;
    const families = ["Times New Roman", "Arial", "Georgia", "Calibri", "Verdana", "Courier New"];
    const loads = families.flatMap((family) => [
      document.fonts.load(`11px "${family}"`),
      document.fonts.load(`bold 11px "${family}"`),
      document.fonts.load(`italic 11px "${family}"`),
      document.fonts.load(`bold italic 11px "${family}"`)
    ]);
    Promise.all(loads)
      .then(() => { if (!cancelled) setFontsReady(true); })
      .catch(() => { if (!cancelled) setFontsReady(true); });
    return () => { cancelled = true; };
  }, []);

  const bump = () => {
    setRevision((value) => value + 1);
    onChangeRef.current?.();
  };

  const syncHistory = () => {
    const canUndo = history.canUndo();
    const canRedo = history.canRedo();
    setHistoryState((previous) =>
      previous.canUndo === canUndo && previous.canRedo === canRedo ? previous : { canUndo, canRedo }
    );
  };

  const checkpoint = (coalesceKey?: string) => {
    const before = history.undoDepth();
    history.checkpoint(model, coalesceKey ? { coalesceKey } : undefined);
    if (history.undoDepth() !== before || history.canRedo()) syncHistory();
  };

  const commit = (mutate: () => void, coalesceKey?: string) => {
    checkpoint(coalesceKey);
    mutate();
    bump();
  };

  /** Typing keeps the focused DOM intact; counts refresh without repaginating. */
  const scheduleStats = () => {
    if (statsTimer.current !== null) window.clearTimeout(statsTimer.current);
    statsTimer.current = window.setTimeout(() => {
      statsTimer.current = null;
      setStatsVersion((value) => value + 1);
    }, 180);
  };

  const editRuns = (block: ParagraphBlock, runs: ParagraphRun[], key: string) => {
    checkpoint(`text:${key}`);
    block.runs = runs.length > 0 ? runs : [{ type: "text", text: "" }];
    onChangeRef.current?.();
    scheduleStats();
  };

  const editParagraphRange = (
    block: ParagraphBlock,
    range: { start: number; end: number },
    runs: ParagraphRun[],
    key: string
  ) => {
    checkpoint(`text:${key}`);
    block.runs = spliceRuns(block.runs, range.start, range.end, runs);
    if (block.runs.length === 0) block.runs = [{ type: "text", text: "" }];
    onChangeRef.current?.();
    scheduleStats();
  };

  const modelIdentity = useRef(model);
  useLayoutEffect(() => {
    if (modelIdentity.current === model) return;
    modelIdentity.current = model;
    // contentEditable owns its child DOM; remount the page tree so a newly
    // adopted document cannot leave stale paragraph text behind.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (statsTimer.current !== null) {
      window.clearTimeout(statsTimer.current);
      statsTimer.current = null;
    }
    measuredBlocks.current.clear();
    measuredRows.current.clear();
    blockRefs.current = [];
    rowRefs.current.clear();
    setDocumentEpoch((value) => value + 1);
    historyRef.current?.reset();
    setSelection(null);
    setAutoFocusIndex(null);
    setFocusRequest(null);
    setPageNumberTarget("footer");
    setLocalError(null);
    setHistoryState({ canUndo: false, canRedo: false });
  }, [model]);

  const undo = () => {
    const previous = history.undo(model);
    if (!previous) return;
    Object.assign(model, previous);
    // Blur so the focused paragraph re-reads the restored model.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setSelection(null);
    setAutoFocusIndex(null);
    syncHistory();
    bump();
  };

  const redo = () => {
    const next = history.redo(model);
    if (!next) return;
    Object.assign(model, next);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setSelection(null);
    setAutoFocusIndex(null);
    syncHistory();
    bump();
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === "s") {
        event.preventDefault();
        onSaveRef.current();
        return;
      }
      if (key === "f") {
        event.preventDefault();
        setFindOpen(true);
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (key === "z") {
        event.preventDefault();
        if (event.shiftKey) redo(); else undo();
      } else if (key === "y") {
        event.preventDefault();
        redo();
      } else if (key === "b") {
        event.preventDefault();
        inlineFormatRef.current("bold");
      } else if (key === "i") {
        event.preventDefault();
        inlineFormatRef.current("italic");
      } else if (key === "u") {
        event.preventDefault();
        inlineFormatRef.current("underline");
      } else if (event.shiftKey && event.code === "Period") {
        event.preventDefault();
        inlineFormatRef.current("superscript");
      } else if (event.shiftKey && event.code === "Comma") {
        event.preventDefault();
        inlineFormatRef.current("subscript");
      } else if (key === "\\") {
        event.preventDefault();
        inlineFormatRef.current("removeFormat");
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [model]);

  useEffect(() => {
    if (!findOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFindOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [findOpen]);

  useEffect(() => {
    if (selection?.kind === "header") setPageNumberTarget("header");
    else if (selection?.kind === "footer") setPageNumberTarget("footer");
  }, [selection]);

  const selectedParagraph = getParagraph(model, selection);
  const selectedMarks = selectedParagraph ? firstMarks(selectedParagraph) : undefined;
  const selectedAlignment = selectedParagraph?.alignment ?? "left";
  const lineSpacingValue = selectedParagraph?.lineSpacing ?? 0;
  const spaceBeforeValue = selectedParagraph?.spaceBefore ?? 0;
  const spaceAfterValue = selectedParagraph?.spaceAfter ?? 0;
  const selectedTableIndex =
    selection?.kind === "cell" ? selection.tableIndex : selection?.kind === "table" ? selection.tableIndex : null;

  function updateSelectedParagraph(mutate: (block: ParagraphBlock) => void) {
    if (!selectedParagraph) return;
    commit(() => mutate(selectedParagraph));
  }

  function editableElementAtSelection(): HTMLElement | null {
    const domSelection = window.getSelection();
    if (!domSelection || domSelection.rangeCount === 0) return null;
    const node = domSelection.anchorNode;
    const element = node instanceof Element ? node : node?.parentElement ?? null;
    const editable = element?.closest(".editable-paragraph");
    return editable instanceof HTMLElement ? editable : null;
  }

  /**
   * Applies inline formatting to a non-collapsed selection using the browser's
   * rich-text command, then reads the resulting DOM back into model runs. With
   * no selection it toggles the mark for the whole paragraph.
   */
  function applyInlineFormat(command: InlineCommand) {
    if (!selectedParagraph) return;
    if (command === "removeFormat") {
      // Clear the whole paragraph: execCommand("removeFormat") does not always
      // drop vertical-align superscript/subscript styling.
      updateSelectedParagraph((block) => {
        for (const run of block.runs) {
          if (run.type === "text") delete run.marks;
        }
      });
      return;
    }

    const domSelection = window.getSelection();
    const editable = editableElementAtSelection();
    if (domSelection && !domSelection.isCollapsed && editable) {
      document.execCommand("styleWithCSS", false, "true");
      document.execCommand(command);
      editRuns(selectedParagraph, parseRunsFromElement(editable), selectionKey(selection) ?? "paragraph");
      bump();
      return;
    }

    const marks = firstMarks(selectedParagraph);
    const patch: Partial<TextMarks> =
      command === "bold" ? { bold: !marks?.bold } :
      command === "italic" ? { italic: !marks?.italic } :
      command === "underline" ? { underline: !marks?.underline } :
      command === "strikeThrough" ? { strikethrough: !marks?.strikethrough } :
      command === "superscript" ? { superscript: !marks?.superscript, subscript: false } :
      { subscript: !marks?.subscript, superscript: false };
    updateSelectedParagraph((block) => applyMarks(block, patch));
  }

  useEffect(() => {
    inlineFormatRef.current = applyInlineFormat;
  });

  useEffect(() => () => {
    if (statsTimer.current !== null) window.clearTimeout(statsTimer.current);
  }, []);

  function paragraphWithRuns(source: ParagraphBlock, runs: ParagraphRun[]): ParagraphBlock {
    return {
      type: "paragraph",
      ...(source.alignment ? { alignment: source.alignment } : {}),
      ...(source.leftIndent !== undefined ? { leftIndent: source.leftIndent } : {}),
      ...(source.rightIndent !== undefined ? { rightIndent: source.rightIndent } : {}),
      ...(source.firstLineIndent !== undefined ? { firstLineIndent: source.firstLineIndent } : {}),
      ...(source.lineSpacing !== undefined ? { lineSpacing: source.lineSpacing } : {}),
      ...(source.spaceBefore !== undefined ? { spaceBefore: source.spaceBefore } : {}),
      ...(source.spaceAfter !== undefined ? { spaceAfter: source.spaceAfter } : {}),
      ...(source.tabStops ? { tabStops: source.tabStops } : {}),
      ...(source.bulleted ? { bulleted: true } : {}),
      ...(source.numbered ? { numbered: true } : {}),
      ...(source.bulletType ? { bulletType: source.bulletType } : {}),
      ...(source.numberType ? { numberType: source.numberType } : {}),
      ...(source.listLevel !== undefined ? { listLevel: source.listLevel } : {}),
      ...(source.listId !== undefined ? { listId: source.listId } : {}),
      runs: runs.length > 0 ? runs : [{ type: "text", text: "" }]
    };
  }

  function insertBodyBlock(block: DocumentBlock, afterIndex?: number): number {
    const index = afterIndex ?? (selection?.kind === "body" ? selection.index + 1 : model.blocks.length);
    commit(() => {
      model.blocks.splice(Math.max(0, Math.min(index, model.blocks.length)), 0, block);
    });
    return index;
  }

  function splitBodyParagraph(index: number, offset: number) {
    const block = model.blocks[index];
    if (block?.type !== "paragraph") return;
    commit(() => {
      const [left, right] = splitRuns(block.runs, offset);
      block.runs = left.length > 0 ? left : [{ type: "text", text: "" }];
      model.blocks.splice(index + 1, 0, paragraphWithRuns(block, right));
      setSelection({ kind: "body", index: index + 1 });
      setAutoFocusIndex(index + 1);
    });
  }

  function splitSectionParagraph(kind: "header" | "footer", index: number, offset: number) {
    const list = kind === "header" ? model.header : model.footer;
    const block = list[index];
    if (block?.type !== "paragraph") return;
    commit(() => {
      const [left, right] = splitRuns(block.runs, offset);
      block.runs = left.length > 0 ? left : [{ type: "text", text: "" }];
      list.splice(index + 1, 0, paragraphWithRuns(block, right));
      setSelection({ kind, index: index + 1 });
      setFocusRequest({ kind, index: index + 1 });
    });
  }

  function splitCellParagraph(
    tableIndex: number,
    row: number,
    cell: number,
    blockIndex: number,
    offset: number
  ) {
    const table = model.blocks[tableIndex];
    if (table?.type !== "table") return;
    const cellBlock = table.rows[row]?.cells[cell]?.blocks[blockIndex];
    if (cellBlock?.type !== "paragraph") return;
    commit(() => {
      const [left, right] = splitRuns(cellBlock.runs, offset);
      cellBlock.runs = left.length > 0 ? left : [{ type: "text", text: "" }];
      table.rows[row]!.cells[cell]!.blocks.splice(blockIndex + 1, 0, paragraphWithRuns(cellBlock, right));
      setSelection({ kind: "cell", tableIndex, row, cell, blockIndex: blockIndex + 1 });
      setFocusRequest({ kind: "cell", tableIndex, row, cell, blockIndex: blockIndex + 1 });
    });
  }

  function addParagraph() {
    const paragraph = emptyParagraph();
    if (selection?.kind === "cell") {
      const table = model.blocks[selection.tableIndex];
      if (table?.type === "table") {
        const target = {
          tableIndex: selection.tableIndex,
          row: selection.row,
          cell: selection.cell,
          blockIndex: selection.blockIndex + 1
        };
        commit(() => {
          table.rows[target.row]?.cells[target.cell]?.blocks.splice(target.blockIndex, 0, paragraph);
        });
        setSelection({ kind: "cell", ...target });
        setFocusRequest({ kind: "cell", ...target });
        return;
      }
    }
    if (selection?.kind === "header") {
      const index = selection.index + 1;
      commit(() => { model.header.splice(index, 0, paragraph); });
      setSelection({ kind: "header", index });
      setFocusRequest({ kind: "header", index });
      return;
    }
    if (selection?.kind === "footer") {
      const index = selection.index + 1;
      commit(() => { model.footer.splice(index, 0, paragraph); });
      setSelection({ kind: "footer", index });
      setFocusRequest({ kind: "footer", index });
      return;
    }
    const index = insertBodyBlock(paragraph);
    setSelection({ kind: "body", index });
    setAutoFocusIndex(index);
  }

  function addPageBreak() {
    insertBodyBlock({ type: "pageBreak" });
  }

  function addHeader() {
    const index = model.header.length;
    commit(() => {
      model.header.push(emptyParagraph());
    });
    setSelection({ kind: "header", index });
    setFocusRequest({ kind: "header", index });
  }

  function addFooter() {
    const index = model.footer.length;
    commit(() => {
      model.footer.push(emptyParagraph());
    });
    setSelection({ kind: "footer", index });
    setFocusRequest({ kind: "footer", index });
  }

  function toggleOrientation() {
    commit(() => {
      model.page = {
        ...model.page,
        orientation: model.page.orientation === "portrait" ? "landscape" : "portrait"
      };
    });
  }

  function updatePageSettings(patch: PageSettingsPatch) {
    commit(() => {
      model.page = {
        ...model.page,
        ...patch,
        margins: patch.margins ? { ...model.page.margins, ...patch.margins } : model.page.margins
      };
    });
  }

  function updatePageNumber(attributes: PageSectionAttributes) {
    commit(() => {
      if (pageNumberTarget === "header") model.headerAttributes = attributes;
      else model.footerAttributes = attributes;
    });
  }

  function removePageNumber() {
    commit(() => {
      if (pageNumberTarget === "header") {
        model.headerAttributes = removePageNumberAttributes(model.headerAttributes);
      } else {
        model.footerAttributes = removePageNumberAttributes(model.footerAttributes);
      }
    });
  }

  function handlePanelToggle(event: SyntheticEvent<HTMLDetailsElement>) {
    const current = event.currentTarget;
    if (!current.open) return;
    const toolbar = current.parentElement;
    if (!toolbar) return;
    for (const panel of toolbar.querySelectorAll<HTMLDetailsElement>("details.tool-details")) {
      if (panel !== current) panel.open = false;
    }
  }

  function replaceAll() {
    const search = findQuery;
    if (!search) return;

    const changes: Array<{ block: ParagraphBlock; runs: ParagraphRun[] }> = [];
    let count = 0;
    const collect = (block: ParagraphBlock) => {
      const result = replaceInRuns(block.runs, search, replaceQuery);
      if (result.count > 0) {
        changes.push({ block, runs: result.runs });
        count += result.count;
      }
    };
    forEachParagraph(model.blocks, collect);
    forEachParagraph(model.header, collect);
    forEachParagraph(model.footer, collect);

    if (count === 0) {
      setFindResult(0);
      return;
    }
    commit(() => {
      for (const change of changes) change.block.runs = change.runs;
    });
    setFindResult(count);
  }

  function toggleList(kind: "bullet" | "number") {
    if (!selectedParagraph) return;
    commit(() => {
      const block = selectedParagraph;
      const active = kind === "bullet" ? block.bulleted : block.numbered;
      if (active) {
        delete block.bulleted;
        delete block.numbered;
        delete block.bulletType;
        delete block.numberType;
        delete block.listLevel;
        delete block.listId;
        return;
      }

      let maxListId = 0;
      const track = (paragraph: ParagraphBlock) => {
        if (paragraph.listId !== undefined) maxListId = Math.max(maxListId, paragraph.listId);
      };
      forEachParagraph(model.blocks, track);
      forEachParagraph(model.header, track);
      forEachParagraph(model.footer, track);

      if (kind === "bullet") {
        block.bulleted = true;
        delete block.numbered;
        block.bulletType = "BULLET_TYPE_ELLIPSE";
        delete block.numberType;
      } else {
        block.numbered = true;
        delete block.bulleted;
        block.numberType = "NUMBER_TYPE_NUMBER_DOT";
        delete block.bulletType;
      }
      block.listLevel = 1;
      block.listId = maxListId + 1;
      block.leftIndent = 25;
    });
  }

  function applyMarginPreset(preset: "normal" | "narrow" | "wide") {
    const millimetres = preset === "narrow" ? 10 : preset === "wide" ? 25 : 15;
    const points = millimetres * MM_TO_PT;
    commit(() => {
      model.page = {
        ...model.page,
        margins: { top: points, right: points, bottom: points, left: points }
      };
    });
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
    commit(() => {
      const [block] = model.blocks.splice(index, 1);
      model.blocks.splice(target, 0, block!);
      setSelection({ kind: "body", index: target });
    });
  }

  function deleteBlock() {
    if (selection?.kind === "body") {
      commit(() => {
        model.blocks.splice(selection.index, 1);
        setSelection(null);
      });
      return;
    }
    if (selection?.kind === "cell") {
      const table = model.blocks[selection.tableIndex];
      if (table?.type !== "table") return;
      const cell = table.rows[selection.row]?.cells[selection.cell];
      if (!cell) return;
      commit(() => {
        cell.blocks.splice(selection.blockIndex, 1);
        if (cell.blocks.length === 0) cell.blocks.push(emptyParagraph());
        setSelection({ kind: "table", tableIndex: selection.tableIndex });
      });
      return;
    }
    if (selection?.kind === "table") {
      commit(() => {
        model.blocks.splice(selection.tableIndex, 1);
        setSelection(null);
      });
      return;
    }
    if (selection?.kind === "header" || selection?.kind === "footer") {
      const kind = selection.kind;
      const index = selection.index;
      commit(() => {
        const list = kind === "header" ? model.header : model.footer;
        list.splice(index, 1);
        setSelection(null);
      });
    }
  }

  function cellPosition(): { table: TableBlock; tableIndex: number; row: number; cell: number } | null {
    if (selection?.kind !== "cell") return null;
    const table = model.blocks[selection.tableIndex];
    if (table?.type !== "table") return null;
    return { table, tableIndex: selection.tableIndex, row: selection.row, cell: selection.cell };
  }

  function insertRow(where: "above" | "below") {
    const position = cellPosition();
    if (!position) return;
    commit(() => {
      if (!insertTableRow(position.table, position.row, where, emptyTableCell)) return;
      const row = where === "above" ? position.row : position.row + 1;
      setSelection({ kind: "cell", tableIndex: position.tableIndex, row, cell: position.cell, blockIndex: 0 });
    });
  }

  function removeRow() {
    const position = cellPosition();
    if (!position) return;
    commit(() => {
      if (!removeTableRow(position.table, position.row)) return;
      const row = Math.min(position.row, position.table.rows.length - 1);
      setSelection({ kind: "cell", tableIndex: position.tableIndex, row, cell: position.cell, blockIndex: 0 });
    });
  }

  function insertColumn(where: "left" | "right") {
    const position = cellPosition();
    if (!position) return;
    commit(() => {
      if (!insertTableColumn(position.table, position.cell, where, emptyTableCell)) return;
      const cell = where === "left" ? position.cell : position.cell + 1;
      setSelection({ kind: "cell", tableIndex: position.tableIndex, row: position.row, cell, blockIndex: 0 });
    });
  }

  function removeColumn() {
    const position = cellPosition();
    if (!position) return;
    commit(() => {
      if (!removeTableColumn(position.table, position.cell)) return;
      const columns = position.table.rows[0]?.cells.length ?? 1;
      const cell = Math.min(position.cell, columns - 1);
      setSelection({ kind: "cell", tableIndex: position.tableIndex, row: position.row, cell, blockIndex: 0 });
    });
  }

  function clearCurrentCell() {
    if (selection?.kind !== "cell") return;
    const table = model.blocks[selection.tableIndex];
    if (table?.type !== "table") return;
    const cell = table.rows[selection.row]?.cells[selection.cell];
    if (!cell) return;
    commit(() => clearTableCell(cell, emptyParagraph));
  }

  function mergeCurrentCellRight() {
    const position = cellPosition();
    if (!position) return;
    commit(() => {
      if (mergeTableCellRight(position.table, position.row, position.cell)) {
        setSelection({ kind: "cell", tableIndex: position.tableIndex, row: position.row, cell: position.cell, blockIndex: 0 });
      }
    });
  }

  function splitCurrentCell() {
    const position = cellPosition();
    if (!position) return;
    commit(() => {
      if (splitTableCell(position.table, position.row, position.cell, emptyTableCell)) {
        setSelection({ kind: "cell", tableIndex: position.tableIndex, row: position.row, cell: position.cell, blockIndex: 0 });
      }
    });
  }

  function updateCurrentCell(patch: Partial<TableCell>) {
    const position = cellPosition();
    if (!position) return;
    commit(() => {
      const cell = position.table.rows[position.row]?.cells[position.cell];
      if (cell) Object.assign(cell, patch);
    });
  }

  function updateTableBorder(block: TableBlock, mode: "cell" | "none") {
    commit(() => {
      block.border = mode === "none"
        ? { width: 0, style: "none", edges: [] }
        : { width: 0.5, style: "solid", color: "#4a5568", edges: ["top", "right", "bottom", "left"] };
    });
  }

  function updateTableBorderColor(block: TableBlock, color: string) {
    commit(() => {
      block.border = block.border && block.border.style !== "none"
        ? { ...block.border, color }
        : { width: 0.5, style: "solid", color, edges: ["top", "right", "bottom", "left"] };
    });
  }

  function updateTableBorderWidth(block: TableBlock, width: number) {
    commit(() => {
      block.border = block.border && block.border.style !== "none"
        ? { ...block.border, width }
        : { width, style: "solid", color: "#4a5568", edges: ["top", "right", "bottom", "left"] };
    });
  }

  function deleteTableAt(tableIndex: number) {
    commit(() => {
      model.blocks.splice(tableIndex, 1);
      setSelection(null);
    });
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
      const block: ImageBlock = {
        type: "image",
        assetId: id,
        alt: file.name,
        width: Math.round(probe.naturalWidth * scale),
        height: Math.round(probe.naturalHeight * scale)
      };
      const asset = { id, mediaType: file.type, data: bytes, fileName: file.name };

      const currentSelection = selection;
      if (currentSelection?.kind === "cell") {
        const cellSelection = currentSelection;
        const table = model.blocks[cellSelection.tableIndex];
        const cell = table?.type === "table"
          ? table.rows[cellSelection.row]?.cells[cellSelection.cell]
          : undefined;
        if (cell) {
          const insertAt = cellSelection.blockIndex + 1;
          commit(() => {
            model.assets.push(asset);
            cell.blocks.splice(insertAt, 0, block);
            setSelection({ kind: "cell", tableIndex: cellSelection.tableIndex, row: cellSelection.row, cell: cellSelection.cell, blockIndex: insertAt });
          });
          return;
        }
      }

      const index = currentSelection?.kind === "body" ? currentSelection.index + 1 : model.blocks.length;
      commit(() => {
        model.assets.push(asset);
        model.blocks.splice(Math.max(0, Math.min(index, model.blocks.length)), 0, block);
      });
    } catch (cause) {
      setLocalError(cause instanceof Error ? cause.message : "Görsel eklenemedi.");
    }
  }

  const page = model.page;
  const marginMm = Math.round(page.margins.left / MM_TO_PT);
  const marginPreset: "normal" | "narrow" | "wide" =
    marginMm <= 12 ? "narrow" : marginMm >= 22 ? "wide" : "normal";
  const landscape = page.orientation === "landscape";
  const widthPt = landscape ? page.height : page.width;
  const heightPt = landscape ? page.width : page.height;
  const widthMm = (widthPt * 25.4) / 72;
  const heightMm = (heightPt * 25.4) / 72;

  useEffect(() => {
    if (fitMode === "none") return;
    const element = canvasRef.current;
    if (!element) return;
    const update = () => {
      const availableWidth = element.clientWidth - 48;
      const availableHeight = element.clientHeight - 48;
      const pageWidthPx = (widthMm * 96) / 25.4;
      const pageHeightPx = (heightMm * 96) / 25.4;
      const fitted = fitMode === "width"
        ? availableWidth / pageWidthPx
        : Math.min(availableWidth / pageWidthPx, availableHeight / pageHeightPx);
      setZoom(Math.min(1, Math.max(0.25, fitted)));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [fitMode, widthMm]);

  useEffect(() => {
    try {
      window.localStorage.setItem(ZOOM_KEY, String(zoom));
      window.localStorage.setItem(ZOOM_FIT_KEY, fitMode);
    } catch {
      /* depo kapalıysa tercih yalnızca bu oturumda geçerli */
    }
  }, [zoom, fitMode]);

  const defaultStyle = model.styles.find((style) => style.name === "hvl-default") ?? model.styles.find((style) => style.name === "default");
  const defaultFamily = defaultStyle?.fontFamily ?? "Times New Roman";
  const defaultSize = defaultStyle?.fontSize ?? 11;
  const pageContentWidthPt = widthPt - page.margins.left - page.margins.right;
  const contentHeight = pageContentHeight(model, pageContentWidthPt, heightPt, defaultFamily, defaultSize);
  const pages = useMemo(
    () => paginateBlocks(
      model.blocks,
      contentHeight,
      pageContentWidthPt,
      model,
      defaultFamily,
      defaultSize,
      {
        block: (index) => measuredBlocks.current.get(index),
        row: (tableIndex, rowIndex) => measuredRows.current.get(tableIndex)?.get(rowIndex)
      }
    ),
    [model, revision, contentHeight, pageContentWidthPt, defaultFamily, defaultSize, fontsReady, measureVersion]
  );
  useLayoutEffect(() => {
    let changed = false;
    const measureElement = (element: HTMLElement | null): number | undefined => {
      if (!element) return undefined;
      const style = window.getComputedStyle(element);
      return element.getBoundingClientRect().height +
        (Number.parseFloat(style.marginTop) || 0) +
        (Number.parseFloat(style.marginBottom) || 0);
    };
    blockRefs.current.forEach((element, index) => {
      const height = measureElement(element);
      if (height === undefined) return;
      if (Math.abs((measuredBlocks.current.get(index) ?? -1) - height) > 0.5) {
        measuredBlocks.current.set(index, height);
        changed = true;
      }
    });
    rowRefs.current.forEach((rows, tableIndex) => {
      rows.forEach((element, rowIndex) => {
        const height = element.getBoundingClientRect().height;
        const map = measuredRows.current.get(tableIndex) ?? new Map<number, number>();
        if (Math.abs((map.get(rowIndex) ?? -1) - height) > 0.5) {
          map.set(rowIndex, height);
          measuredRows.current.set(tableIndex, map);
          changed = true;
        }
      });
    });
    if (changed) setMeasureVersion((value) => value + 1);
  }, [model, revision, fontsReady, pages]);
  useEffect(() => {
    setCurrentPage((value) => Math.min(Math.max(1, value), pages.length));
  }, [pages.length]);
  useEffect(() => {
    if (!pdfPlanRef) return;
    pdfPlanRef.current = pages.map((page) => ({
      slices: page.map((slice) => ({
        blockIndex: slice.index,
        paragraphRange: slice.paragraphRange,
        paragraphFirst: slice.paragraphFirst,
        paragraphLast: slice.paragraphLast,
        tableRange: slice.tableRange
      }))
    }));
  }, [pages, pdfPlanRef]);
  const counts = useMemo(
    () => countDocumentText([...model.blocks, ...model.header, ...model.footer]),
    [model, revision, statsVersion]
  );
  const listMarkers = new Map<number, string>();
  {
    const counters = new Map<string, number>();
    model.blocks.forEach((block, index) => {
      if (block.type !== "paragraph") return;
      if (block.bulleted) {
        listMarkers.set(index, "•");
      } else if (block.numbered) {
        const key = String(block.listId ?? "anon");
        const next = (counters.get(key) ?? 0) + 1;
        counters.set(key, next);
        listMarkers.set(index, `${next}.`);
      }
    });
  }

  function tableCellContentWidth(table: TableBlock, cellIndex: number): number {
    const total = table.columnWidths?.reduce((sum, value) => sum + value, 0) ?? 0;
    const declared = table.columnWidths?.[cellIndex];
    const effective = declared !== undefined && total > 0
      ? (total > pageContentWidthPt ? (declared / total) * pageContentWidthPt : declared)
      : pageContentWidthPt / (table.rows[0]?.cells.length ?? 1);
    return Math.max(32, effective - 8);
  }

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
          return { block, maxWidth: tableCellContentWidth(table, selection.cell) };
        }
      }
    }
    return null;
  })();

  function resizeSelectedImage(width: number) {
    if (!selectedImage) return;
    const currentWidth = selectedImage.block.width ?? Math.min(selectedImage.maxWidth, 160);
    const currentHeight = selectedImage.block.height ?? currentWidth;
    const size = resizeImageWidth({ width: currentWidth, height: currentHeight }, width, {
      maxWidth: selectedImage.maxWidth
    });
    commit(() => {
      selectedImage.block.width = size.width;
      selectedImage.block.height = size.height;
    }, `resize:${selectionKey(selection) ?? "image"}`);
  }

  function beginImageResize(
    event: ReactPointerEvent<HTMLSpanElement>,
    block: ImageBlock,
    maxWidth: number,
    key: string
  ) {
    event.preventDefault();
    event.stopPropagation();
    const handle = event.currentTarget;
    const startX = event.clientX;
    const startSize = {
      width: block.width ?? Math.min(maxWidth, 160),
      height: block.height ?? Math.min(maxWidth, 160)
    };
    // Screen pixels to points: 1pt = 4/3 CSS px at 100% and the page is zoomed.
    const pxToPt = 72 / (96 * zoom);
    checkpoint(`resize:${key}`);
    handle.setPointerCapture(event.pointerId);

    const onMove = (moveEvent: PointerEvent) => {
      const size = resizeImageWidth(startSize, startSize.width + (moveEvent.clientX - startX) * pxToPt, { maxWidth });
      block.width = size.width;
      block.height = size.height;
      bump();
    };
    const onEnd = () => {
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", onEnd);
      handle.removeEventListener("pointercancel", onEnd);
      if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
    };
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onEnd);
    handle.addEventListener("pointercancel", onEnd);
  }

  function renderSectionBlocks(blocks: DocumentBlock[], kind: "header" | "footer", pageIndex: number, totalPages: number) {
    const attributes = kind === "header" ? model.headerAttributes : model.footerAttributes;
    const number = pageNumberText(attributes, pageIndex, totalPages);
    return [
      ...blocks.map((block, index) => {
        if (block.type === "paragraph") {
          return (
            <EditableParagraph
              key={`${kind}-${documentEpoch}-${index}`}
              block={block}
              selected={selection?.kind === kind && selection.index === index}
              autoFocus={focusRequest?.kind === kind && focusRequest.index === index}
              onAutoFocused={() => setFocusRequest(null)}
              onFocus={() => setSelection({ kind, index })}
              onBlur={() => bump()}
              onRuns={(runs) => editRuns(block, runs, `${kind}:${index}`)}
              onSplit={(offset) => splitSectionParagraph(kind, index, offset)}
            />
          );
        }
        if (block.type === "image") {
          return (
            <div className={`editor-image-block ${kind}`} key={`${kind}-${documentEpoch}-${index}`}>
              {imageDataUrl(model, block.assetId)
                ? <img src={imageDataUrl(model, block.assetId)} alt={block.alt ?? ""} style={{ width: block.width ? `${block.width}pt` : undefined, maxWidth: "100%", height: "auto" }} />
                : <span className="editor-image-missing">Görsel bulunamadı</span>}
            </div>
          );
        }
        return null;
      }),
      number ? (
        <div
          key={`${kind}-page-number`}
          className="editor-page-number"
          style={{ textAlign: number.alignment, ...marksStyle(number.marks) }}
        >
          {number.text}
        </div>
      ) : null
    ];
  }

  function renderBodyBlock(
    block: DocumentBlock,
    index: number,
    tableRange?: TableRange,
    paragraphRange?: { start: number; end: number },
    paragraphFlags?: { first: boolean; last: boolean }
  ) {
    if (block.type === "paragraph") {
      const isFragment = paragraphRange !== undefined;
      const isFirst = paragraphFlags?.first ?? true;
      const isLast = paragraphFlags?.last ?? true;
      const fragment: ParagraphBlock = isFragment
        ? {
            ...block,
            runs: sliceRuns(block.runs, paragraphRange.start, paragraphRange.end),
            firstLineIndent: isFirst ? block.firstLineIndent : 0,
            spaceBefore: isFirst ? block.spaceBefore : undefined,
            spaceAfter: isLast ? block.spaceAfter : undefined
          }
        : block;
      return (
        <EditableParagraph
          key={`body-p-${documentEpoch}-${index}-${paragraphRange?.start ?? 0}-${listMarkers.get(index) ? "list" : "plain"}`}
          block={fragment}
          selected={selection?.kind === "body" && selection.index === index}
          autoFocus={autoFocusIndex === index && isFirst}
          onAutoFocused={() => setAutoFocusIndex(null)}
          placeholder={
            !isFragment && model.blocks.length === 1 && paragraphText(block).trim() === ""
              ? "Metni yazmak için tıklayın…"
              : undefined
          }
          listMarker={isFirst ? listMarkers.get(index) : undefined}
          textAlignLast={isLast ? undefined : "justify"}
          onFocus={() => setSelection({ kind: "body", index })}
          onBlur={() => bump()}
          onRuns={(runs) => {
            if (paragraphRange) {
              editParagraphRange(block, paragraphRange, runs, `body:${index}:${paragraphRange.start}`);
            } else {
              editRuns(block, runs, `body:${index}`);
            }
          }}
          onSplit={(offset) => splitBodyParagraph(index, (paragraphRange?.start ?? 0) + offset)}
          blockRef={isFragment ? undefined : (element) => { blockRefs.current[index] = element; }}
        />
      );
    }
    if (block.type === "image") {
      const imageSelected = selection?.kind === "body" && selection.index === index;
      return (
        <div
          key={`body-i-${documentEpoch}-${index}`}
          ref={(element) => { blockRefs.current[index] = element; }}
          className={`editor-image-block${imageSelected ? " is-selected" : ""}`}
          onClick={() => setSelection({ kind: "body", index })}
        >
          {imageDataUrl(model, block.assetId) ? (
            <span className="image-frame">
              <img src={imageDataUrl(model, block.assetId)} alt={block.alt ?? ""} style={{ width: block.width ? `${block.width}pt` : undefined, maxWidth: "100%", height: "auto" }} />
              {imageSelected && (
                <span
                  className="image-resize-handle"
                  role="slider"
                  aria-label="Görsel genişliği"
                  onPointerDown={(event) => beginImageResize(event, block, pageContentWidthPt, `body:${index}`)}
                />
              )}
            </span>
          ) : <span className="editor-image-missing">Görsel bulunamadı</span>}
        </div>
      );
    }
    if (block.type === "table") {
      const totalWidth = block.columnWidths?.reduce((sum, width) => sum + width, 0) ?? 0;
      const tableBorderless = block.border?.style === "none" || (block.border?.width ?? 0) <= 0;
      const cellSelected = selection?.kind === "cell" && selection.tableIndex === index;
      const rows = tableRange ? block.rows.slice(tableRange.start, tableRange.end) : block.rows;
      const toolsVisible = selectedTableIndex === index && (
        !tableRange ||
        (selection?.kind === "cell" && selection.row >= tableRange.start && selection.row < tableRange.end)
      );
      return (
        <div
          key={`body-t-${documentEpoch}-${index}-${tableRange?.start ?? 0}`}
          className={`editor-table-wrap${toolsVisible ? " is-selected" : ""}`}
        >
          {toolsVisible && (
            <div className="editor-table-tools">
              <span className="table-tools-label">Satır</span>
              <button type="button" onClick={() => insertRow("above")} disabled={!cellSelected} title="Üste satır ekle">↑ Ekle</button>
              <button type="button" onClick={() => insertRow("below")} disabled={!cellSelected} title="Alta satır ekle">↓ Ekle</button>
              <button type="button" onClick={removeRow} disabled={!cellSelected || block.rows.length <= 1}>Sil</button>
              <span className="table-tools-label">Sütun</span>
              <button type="button" onClick={() => insertColumn("left")} disabled={!cellSelected} title="Sola sütun ekle">← Ekle</button>
              <button type="button" onClick={() => insertColumn("right")} disabled={!cellSelected} title="Sağa sütun ekle">→ Ekle</button>
              <button type="button" onClick={removeColumn} disabled={!cellSelected || (block.rows[0]?.cells.length ?? 0) <= 1}>Sil</button>
              <button type="button" onClick={clearCurrentCell} disabled={!cellSelected}>Hücreyi temizle</button>
              <button
                type="button"
                onClick={mergeCurrentCellRight}
                disabled={!cellSelected || !cellSelected || (block.rows[selection?.kind === "cell" ? selection.row : 0]?.cells.length ?? 0) <= 1}
                title="Seçili hücreyi sağındakiyle birleştir"
              >
                Sağla birleştir
              </button>
              <button type="button" onClick={splitCurrentCell} disabled={!cellSelected} title="Birleşik hücreyi böl">
                Böl
              </button>
              <label className="table-color-label" title="Hücre arka plan rengi">
                Renk
                <input
                  type="color"
                  aria-label="Hücre arka plan rengi"
                  disabled={!cellSelected}
                  value={
                    selection?.kind === "cell"
                      ? block.rows[selection.row]?.cells[selection.cell]?.backgroundColor ?? "#ffffff"
                      : "#ffffff"
                  }
                  onChange={(event) => updateCurrentCell({ backgroundColor: event.currentTarget.value })}
                />
              </label>
              <select
                className="table-align-select"
                aria-label="Hücre dikey hizalaması"
                disabled={!cellSelected}
                value={
                  selection?.kind === "cell"
                    ? block.rows[selection.row]?.cells[selection.cell]?.verticalAlign ?? "top"
                    : "top"
                }
                onChange={(event) => updateCurrentCell({ verticalAlign: event.currentTarget.value as TableCell["verticalAlign"] })}
              >
                <option value="top">Üst</option>
                <option value="middle">Orta</option>
                <option value="bottom">Alt</option>
              </select>
              <label className="table-color-label" title="Tablo çerçevesi">
                Çerçeve
                <select
                  className="table-align-select"
                  aria-label="Tablo çerçevesi"
                  value={tableBorderless ? "none" : "cell"}
                  onChange={(event) => updateTableBorder(block, event.currentTarget.value as "cell" | "none")}
                >
                  <option value="cell">Hücreli</option>
                  <option value="none">Kenarlıksız</option>
                </select>
              </label>
              {!tableBorderless && (
                <>
                  <label className="table-color-label" title="Tablo kenarlık rengi">
                    Kenar
                    <input
                      type="color"
                      aria-label="Tablo kenarlık rengi"
                      value={block.border?.color ?? "#4a5568"}
                      onChange={(event) => updateTableBorderColor(block, event.currentTarget.value)}
                    />
                  </label>
                  <select
                    className="table-align-select"
                    aria-label="Tablo kenarlık kalınlığı"
                    value={String(block.border?.width ?? 0.5)}
                    onChange={(event) => updateTableBorderWidth(block, Number(event.currentTarget.value))}
                  >
                    {[0.5, 1, 1.5, 2].map((width) => (
                      <option key={width} value={String(width)}>{width} pt</option>
                    ))}
                  </select>
                </>
              )}
              <button type="button" className="danger" onClick={() => deleteTableAt(index)}>Tabloyu sil</button>
            </div>
          )}
          <table className={`editor-table${tableBorderless ? " is-borderless" : ""}`}>
            {block.columnWidths && block.columnWidths.length > 0 && totalWidth > 0 && (
              <colgroup>
                {block.columnWidths.map((width, columnIndex) => (
                  <col key={columnIndex} style={{ width: `${(width / totalWidth) * 100}%` }} />
                ))}
              </colgroup>
            )}
            <tbody>
              {rows.map((row, localRowIndex) => {
                const rowIndex = (tableRange?.start ?? 0) + localRowIndex;
                return (
                <tr
                  key={`${documentEpoch}-${index}-${rowIndex}`}
                  ref={(element) => {
                    const rows = rowRefs.current.get(index) ?? new Map<number, HTMLTableRowElement>();
                    if (element) {
                      rows.set(rowIndex, element);
                      rowRefs.current.set(index, rows);
                    } else {
                      rows.delete(rowIndex);
                    }
                  }}
                  style={row.height ? { height: `${row.height}pt` } : undefined}
                >
                  {row.cells.map((cell, cellIndex) => (
                    <td
                      key={cellIndex}
                      colSpan={cell.colSpan}
                      rowSpan={cell.rowSpan ? Math.min(cell.rowSpan, rows.length - localRowIndex) : undefined}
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
                              key={`${documentEpoch}-${index}-${rowIndex}-${cellIndex}-${cellBlockIndex}`}
                              block={cellBlock}
                              selected={cellSelected}
                              autoFocus={
                                focusRequest?.kind === "cell" &&
                                focusRequest.tableIndex === index &&
                                focusRequest.row === rowIndex &&
                                focusRequest.cell === cellIndex &&
                                focusRequest.blockIndex === cellBlockIndex
                              }
                              onAutoFocused={() => setFocusRequest(null)}
                              onFocus={() => setSelection({ kind: "cell", tableIndex: index, row: rowIndex, cell: cellIndex, blockIndex: cellBlockIndex })}
                              onBlur={() => bump()}
                              onRuns={(runs) => editRuns(cellBlock, runs, `cell:${index}:${rowIndex}:${cellIndex}:${cellBlockIndex}`)}
                              onSplit={(offset) => splitCellParagraph(index, rowIndex, cellIndex, cellBlockIndex, offset)}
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
                              {source ? (
                                <span className="image-frame">
                                  <img src={source} alt={cellBlock.alt ?? ""} style={{ width: cellBlock.width ? `${cellBlock.width}pt` : undefined, maxWidth: "100%", height: "auto" }} />
                                  {cellSelected && (
                                    <span
                                      className="image-resize-handle"
                                      role="slider"
                                      aria-label="Görsel genişliği"
                                      onPointerDown={(event) => beginImageResize(
                                        event,
                                        cellBlock,
                                        tableCellContentWidth(block, cellIndex),
                                        `cell:${index}:${rowIndex}:${cellIndex}`
                                      )}
                                    />
                                  )}
                                </span>
                              ) : <span className="editor-image-missing">Görsel bulunamadı</span>}
                            </div>
                          );
                        }
                        return null;
                      })}
                    </td>
                  ))}
                </tr>
                );
              })}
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
          <button type="button" className="tool" title="Geri al (Ctrl+Z)" aria-label="Geri al" disabled={!historyState.canUndo} onClick={undo}>↶</button>
          <button type="button" className="tool" title="İleri al (Ctrl+Shift+Z)" aria-label="İleri al" disabled={!historyState.canRedo} onClick={redo}>↷</button>
        </div>

        <div className="toolbar-group">
          <button type="button" className={`tool${selectedMarks?.bold ? " is-active" : ""}`} title="Kalın" aria-label="Kalın" disabled={!selectedParagraph} onMouseDown={(event) => event.preventDefault()} onClick={() => applyInlineFormat("bold")}><strong>B</strong></button>
          <button type="button" className={`tool${selectedMarks?.italic ? " is-active" : ""}`} title="İtalik" aria-label="İtalik" disabled={!selectedParagraph} onMouseDown={(event) => event.preventDefault()} onClick={() => applyInlineFormat("italic")}><em>I</em></button>
          <button type="button" className={`tool${selectedMarks?.underline ? " is-active" : ""}`} title="Altı çizili" aria-label="Altı çizili" disabled={!selectedParagraph} onMouseDown={(event) => event.preventDefault()} onClick={() => applyInlineFormat("underline")}><u>U</u></button>
          <button type="button" className={`tool${selectedMarks?.strikethrough ? " is-active" : ""}`} title="Üstü çizili" aria-label="Üstü çizili" disabled={!selectedParagraph} onMouseDown={(event) => event.preventDefault()} onClick={() => applyInlineFormat("strikeThrough")}><s>S</s></button>
          <button type="button" className={`tool${selectedMarks?.superscript ? " is-active" : ""}`} title="Üst simge (Ctrl+Shift+.)" aria-label="Üst simge" disabled={!selectedParagraph} onMouseDown={(event) => event.preventDefault()} onClick={() => applyInlineFormat("superscript")}>x²</button>
          <button type="button" className={`tool${selectedMarks?.subscript ? " is-active" : ""}`} title="Alt simge (Ctrl+Shift+,)" aria-label="Alt simge" disabled={!selectedParagraph} onMouseDown={(event) => event.preventDefault()} onClick={() => applyInlineFormat("subscript")}>x₂</button>
          <button type="button" className="tool" title="Biçimi temizle (Ctrl+\)" aria-label="Biçimi temizle" disabled={!selectedParagraph} onMouseDown={(event) => event.preventDefault()} onClick={() => applyInlineFormat("removeFormat")}>Tx</button>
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
          <input
            className="tool-color"
            type="color"
            aria-label="Vurgu rengi"
            title="Vurgu rengi"
            value={selectedMarks?.background ?? "#fff3a3"}
            disabled={!selectedParagraph}
            onChange={(event) => updateSelectedParagraph((block) => applyMarks(block, { background: event.currentTarget.value }))}
          />
          <button
            type="button"
            className="tool"
            title="Vurguyu kaldır"
            aria-label="Vurguyu kaldır"
            disabled={!selectedParagraph}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => updateSelectedParagraph((block) => {
              for (const run of block.runs) {
                if (run.type === "text") delete run.marks?.background;
              }
            })}
          >
            ▨
          </button>
        </div>

        <div className="toolbar-group">
          {(["left", "center", "right", "justify"] as TextAlignment[]).map((alignment) => (
            <button
              key={alignment}
              type="button"
              className={`tool${selectedAlignment === alignment ? " is-active" : ""}`}
              title={{ left: "Sola hizala", center: "Ortala", right: "Sağa hizala", justify: "İki yana yasla" }[alignment]}
              aria-label={{ left: "Sola hizala", center: "Ortala", right: "Sağa hizala", justify: "İki yana yasla" }[alignment]}
              disabled={!selectedParagraph}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => updateSelectedParagraph((block) => { block.alignment = alignment; })}
            >
              {{ left: "⬅", center: "↔", right: "➡", justify: "☰" }[alignment]}
            </button>
          ))}
        </div>

        <details className="tool-details" name="editor-panel" onToggle={handlePanelToggle}>
          <summary className="tool tool-wide" title="Paragraf aralıkları ve girinti">Paragraf ▾</summary>
          <div className="paragraph-panel">
            <label>
              Satır aralığı
              <select
                value={String(lineSpacingValue)}
                disabled={!selectedParagraph}
                onChange={(event) => {
                  const value = Number(event.currentTarget.value);
                  updateSelectedParagraph((block) => {
                    if (value === 0) delete block.lineSpacing;
                    else block.lineSpacing = value;
                  });
                }}
              >
                {![0, 0.08, 0.15, 0.5, 1].includes(lineSpacingValue) && (
                  <option value={String(lineSpacingValue)}>{lineSpacingValue.toFixed(2)}</option>
                )}
                <option value="0">1,0</option>
                <option value="0.08">1,08</option>
                <option value="0.15">1,15</option>
                <option value="0.5">1,5</option>
                <option value="1">2,0</option>
              </select>
            </label>
            <label>
              Sol girinti (pt)
              <input
                type="number"
                min={0}
                max={360}
                step={1}
                value={Math.round(selectedParagraph?.leftIndent ?? 0)}
                disabled={!selectedParagraph}
                onChange={(event) => {
                  const value = Number(event.currentTarget.value);
                  updateSelectedParagraph((block) => {
                    if (!value) delete block.leftIndent;
                    else block.leftIndent = Math.max(0, value);
                  });
                }}
              />
            </label>
            <label>
              Sağ girinti (pt)
              <input
                type="number"
                min={0}
                max={360}
                step={1}
                value={Math.round(selectedParagraph?.rightIndent ?? 0)}
                disabled={!selectedParagraph}
                onChange={(event) => {
                  const value = Number(event.currentTarget.value);
                  updateSelectedParagraph((block) => {
                    if (!value) delete block.rightIndent;
                    else block.rightIndent = Math.max(0, value);
                  });
                }}
              />
            </label>
            <label>
              İlk satır (pt)
              <input
                type="number"
                min={0}
                max={360}
                step={0.5}
                value={Math.round((selectedParagraph?.firstLineIndent ?? 0) * 10) / 10}
                disabled={!selectedParagraph}
                onChange={(event) => {
                  const value = Number(event.currentTarget.value);
                  updateSelectedParagraph((block) => {
                    if (!value) delete block.firstLineIndent;
                    else block.firstLineIndent = Math.max(0, value);
                  });
                }}
              />
            </label>
            <label>
              Önce
              <select
                value={String(spaceBeforeValue)}
                disabled={!selectedParagraph}
                onChange={(event) => {
                  const value = Number(event.currentTarget.value);
                  updateSelectedParagraph((block) => {
                    if (value === 0) delete block.spaceBefore;
                    else block.spaceBefore = value;
                  });
                }}
              >
                {![0, 6, 12, 18].includes(spaceBeforeValue) && (
                  <option value={String(spaceBeforeValue)}>{spaceBeforeValue} pt</option>
                )}
                {[0, 6, 12, 18].map((value) => <option key={value} value={value}>{value} pt</option>)}
              </select>
            </label>
            <label>
              Sonra
              <select
                value={String(spaceAfterValue)}
                disabled={!selectedParagraph}
                onChange={(event) => {
                  const value = Number(event.currentTarget.value);
                  updateSelectedParagraph((block) => {
                    if (value === 0) delete block.spaceAfter;
                    else block.spaceAfter = value;
                  });
                }}
              >
                {![0, 6, 12, 18].includes(spaceAfterValue) && (
                  <option value={String(spaceAfterValue)}>{spaceAfterValue} pt</option>
                )}
                {[0, 6, 12, 18].map((value) => <option key={value} value={value}>{value} pt</option>)}
              </select>
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={(selectedParagraph?.firstLineIndent ?? 0) > 0}
                disabled={!selectedParagraph}
                onChange={(event) => {
                  const checked = event.currentTarget.checked;
                  updateSelectedParagraph((block) => {
                    if (checked) block.firstLineIndent = 35.43;
                    else delete block.firstLineIndent;
                  });
                }}
              />
              İlk satır girintisi
            </label>
            <button
              type="button"
              disabled={!selectedParagraph}
              onClick={() => updateSelectedParagraph((block) => {
                delete block.lineSpacing;
                delete block.spaceBefore;
                delete block.spaceAfter;
                delete block.firstLineIndent;
              })}
            >
              Aralıkları sıfırla
            </button>
          </div>
        </details>

        <details className="tool-details" name="editor-panel" onToggle={handlePanelToggle}>
          <summary className="tool tool-wide" title="Sayfa boyutu, yön ve kenar boşlukları">Sayfa ayarı ▾</summary>
          <PageSettingsPanel page={model.page} onChange={updatePageSettings} />
        </details>

        <details className="tool-details" name="editor-panel" onToggle={handlePanelToggle}>
          <summary className="tool tool-wide" title="Üst veya alt bilgiye sayfa numarası ekle">Sayfa no ▾</summary>
          <PageNumberPanel
            target={pageNumberTarget}
            onTargetChange={setPageNumberTarget}
            attributes={pageNumberTarget === "header" ? model.headerAttributes : model.footerAttributes}
            onChange={updatePageNumber}
            onRemove={removePageNumber}
          />
        </details>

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
          <button type="button" className="tool tool-wide" onClick={addParagraph}>Paragraf ekle</button>
          <button type="button" className="tool tool-wide" onClick={addPageBreak}>Sayfa sonu</button>
          <button type="button" className={`tool${selectedParagraph?.bulleted ? " is-active" : ""}`} title="Madde işaretli liste" aria-label="Madde işaretli liste" disabled={!selectedParagraph} onMouseDown={(event) => event.preventDefault()} onClick={() => toggleList("bullet")}>•</button>
          <button type="button" className={`tool${selectedParagraph?.numbered ? " is-active" : ""}`} title="Numaralı liste" aria-label="Numaralı liste" disabled={!selectedParagraph} onMouseDown={(event) => event.preventDefault()} onClick={() => toggleList("number")}>1.</button>
          <button
            type="button"
            className="tool"
            title="Girintiyi artır (18 pt)"
            aria-label="Girintiyi artır"
            disabled={!selectedParagraph}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => updateSelectedParagraph((block) => {
              block.leftIndent = Math.min(360, (block.leftIndent ?? 0) + 18);
            })}
          >
            ⇥
          </button>
          <button
            type="button"
            className="tool"
            title="Girintiyi azalt (18 pt)"
            aria-label="Girintiyi azalt"
            disabled={!selectedParagraph}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => updateSelectedParagraph((block) => {
              const value = Math.max(0, (block.leftIndent ?? 0) - 18);
              if (value > 0) block.leftIndent = value;
              else delete block.leftIndent;
            })}
          >
            ⇤
          </button>
          <button type="button" className="tool tool-wide" onClick={addHeader}>Üst bilgi</button>
          <button type="button" className="tool tool-wide" onClick={addFooter}>Alt bilgi</button>
          <button type="button" className="tool tool-wide" title="Sayfa yönünü değiştir" onClick={toggleOrientation}>
            {model.page.orientation === "portrait" ? "Dikey" : "Yatay"}
          </button>
          <select
            className="tool-select"
            aria-label="Kenar boşlukları"
            value={marginPreset}
            onChange={(event) => applyMarginPreset(event.currentTarget.value as "normal" | "narrow" | "wide")}
          >
            <option value="normal">Kenar: Normal</option>
            <option value="narrow">Kenar: Dar</option>
            <option value="wide">Kenar: Geniş</option>
          </select>
        </div>

        <div className="toolbar-group">
          <button type="button" className="tool" title="Yukarı taşı" aria-label="Yukarı taşı" disabled={selection?.kind !== "body"} onClick={() => moveBlock(-1)}>↑</button>
          <button type="button" className="tool" title="Aşağı taşı" aria-label="Aşağı taşı" disabled={selection?.kind !== "body"} onClick={() => moveBlock(1)}>↓</button>
          <button type="button" className="tool tool-danger" title="Seçili bloğu sil" aria-label="Seçili bloğu sil" disabled={!selection} onClick={deleteBlock}>Sil</button>
        </div>

        <div className="toolbar-group">
          <button type="button" className={`tool tool-wide${fitMode === "page" ? " is-active" : ""}`} title="Sayfayı ekrana sığdır" onClick={() => setFitMode("page")}>Sığdır</button>
          <button type="button" className={`tool tool-wide${fitMode === "width" ? " is-active" : ""}`} title="Sayfa genişliğine sığdır" onClick={() => setFitMode("width")}>Genişlik</button>
          <select
            className="tool-select tool-size"
            aria-label="Yakınlaştırma"
            value={[50, 75, 100, 125, 150, 200].includes(Math.round(zoom * 100)) ? String(Math.round(zoom * 100)) : ""}
            onChange={(event) => {
              setFitMode("none");
              setZoom(Number(event.currentTarget.value) / 100);
            }}
          >
            {![50, 75, 100, 125, 150, 200].includes(Math.round(zoom * 100)) && (
              <option value="">{Math.round(zoom * 100)}%</option>
            )}
            {[50, 75, 100, 125, 150, 200].map((percent) => (
              <option key={percent} value={String(percent)}>{percent}%</option>
            ))}
          </select>
          <button type="button" className="tool" title="Yakınlaştır" aria-label="Yakınlaştır" onClick={() => { setFitMode("none"); setZoom((value) => Math.min(2, value + 0.1)); }}>+</button>
          <button type="button" className="tool" title="Uzaklaştır" aria-label="Uzaklaştır" onClick={() => { setFitMode("none"); setZoom((value) => Math.max(0.25, value - 0.1)); }}>−</button>
          <button type="button" className="tool tool-wide" title="Yazdır (Ctrl+P)" onClick={() => window.print()}>Yazdır</button>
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

      {findOpen && (
        <div className="find-panel" role="dialog" aria-label="Bul ve değiştir">
          <div className="find-panel-header">
            <strong>Bul ve Değiştir</strong>
            <button type="button" className="find-close" onClick={() => setFindOpen(false)} aria-label="Kapat">×</button>
          </div>
          <label>
            Aranan
            <input
              autoFocus
              value={findQuery}
              placeholder="Aranacak metin"
              onChange={(event) => {
                setFindQuery(event.currentTarget.value);
                setFindResult(null);
              }}
            />
          </label>
          <label>
            Yeni metin
            <input
              value={replaceQuery}
              placeholder="Yeni metin (boş bırakılırsa silinir)"
              onChange={(event) => setReplaceQuery(event.currentTarget.value)}
            />
          </label>
          <div className="find-panel-actions">
            <button type="button" onClick={replaceAll} disabled={!findQuery}>Tümünü değiştir</button>
            {findResult !== null && <span>{findResult} değişiklik</span>}
          </div>
          <p className="find-hint">Eşleşmeler tek bir biçim aralığı içinde aranır; run biçimleri korunur.</p>
        </div>
      )}

      <div className="editor-main">
      <div
        className="editor-canvas"
        ref={canvasRef}
        onScroll={() => {
          const canvas = canvasRef.current;
          if (!canvas) return;
          let closest = 0;
          let distance = Number.POSITIVE_INFINITY;
          pageRefs.current.forEach((element, index) => {
            if (!element) return;
            const next = Math.abs(element.offsetTop - canvas.scrollTop);
            if (next < distance) {
              distance = next;
              closest = index;
            }
          });
          setCurrentPage(closest + 1);
        }}
      >
        {pages.map((pageBlocks, pageIndex) => (
          <article
            className="editor-page"
            key={`page-${documentEpoch}-${pageIndex}`}
            ref={(element) => { pageRefs.current[pageIndex] = element; }}
            style={{
              width: `${widthMm}mm`,
              minHeight: `${heightMm}mm`,
              padding: `${page.margins.top}pt ${page.margins.right}pt ${page.margins.bottom}pt ${page.margins.left}pt`,
              fontFamily: defaultStyle?.fontFamily ?? "Times New Roman",
              fontSize: defaultStyle?.fontSize ? `${defaultStyle.fontSize}pt` : "11pt",
              zoom
            }}
          >
            {(() => {
              const background = model.background;
              if (!background) return null;
              const asset = model.assets.find((item) => item.id === background.assetId);
              if (!asset) return null;
              const left = background.leftMargin ?? 0;
              const top = background.topMargin ?? 0;
              const right = background.rightMargin ?? 0;
              const bottom = background.bottomMargin ?? 0;
              return (
                <img
                  className="editor-page-background"
                  src={bytesToDataUrl(asset.mediaType, asset.data)}
                  alt=""
                  aria-hidden="true"
                  style={{
                    left: `${left}pt`,
                    top: `${top}pt`,
                    width: `${Math.max(1, widthPt - left - right)}pt`,
                    height: `${Math.max(1, heightPt - top - bottom)}pt`
                  }}
                />
              );
            })()}
            {(model.header.length > 0 || Boolean(model.headerAttributes["pageNumber-spec"])) && (
              <header className="editor-page-header">{renderSectionBlocks(model.header, "header", pageIndex, pages.length)}</header>
            )}
            <div className="editor-page-body">
              {pageBlocks.length > 0
                ? pageBlocks.map(({ block, index, tableRange, paragraphRange, paragraphFirst, paragraphLast }) =>
                    renderBodyBlock(
                      block,
                      index,
                      tableRange,
                      paragraphRange,
                      paragraphRange ? { first: paragraphFirst ?? false, last: paragraphLast ?? false } : undefined
                    )
                  )
                : <p className="editor-page-empty">Bu sayfa boş. Paragraf veya görsel ekleyin.</p>}
            </div>
            {(model.footer.length > 0 || Boolean(model.footerAttributes["pageNumber-spec"])) && (
              <footer className="editor-page-footer">{renderSectionBlocks(model.footer, "footer", pageIndex, pages.length)}</footer>
            )}
            <span className="editor-page-index" title={`Sayfa ${pageIndex + 1} / ${pages.length}`}>
              {pageIndex + 1} / {pages.length}
            </span>
          </article>
        ))}
      </div>
      {thumbnailsOpen && (
        <aside className="thumbnail-rail" aria-label="Sayfa önizlemeleri">
          <div className="thumbnail-rail-title">Sayfalar</div>
          {pages.map((pageBlocks, index) => (
            <PageThumbnail
              key={index}
              model={model}
              pageBlocks={pageBlocks}
              pageIndex={index}
              totalPages={pages.length}
              current={currentPage === index + 1}
              assetUrl={(assetId) => imageDataUrl(model, assetId)}
              onSelect={() => pageRefs.current[index]?.scrollIntoView({ behavior: "smooth", block: "start" })}
            />
          ))}
        </aside>
      )}
      </div>
      <div className="editor-statusbar">
        <span>UDF {model.formatId} · {fileName}</span>
        <span className="page-nav" aria-label="Sayfa gezinme">
          <button
            type="button"
            title="Önceki sayfa"
            disabled={currentPage <= 1}
            onClick={() => pageRefs.current[Math.max(0, currentPage - 2)]?.scrollIntoView({ behavior: "smooth", block: "start" })}
          >
            ‹
          </button>
          <select
            className="page-select"
            value={Math.min(currentPage, pages.length)}
            title="Sayfaya git"
            onChange={(event) => pageRefs.current[Number(event.currentTarget.value) - 1]?.scrollIntoView({ behavior: "smooth", block: "start" })}
          >
            {pages.map((_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}
          </select>
          <span>/ {pages.length}</span>
          <button
            type="button"
            title="Sonraki sayfa"
            disabled={currentPage >= pages.length}
            onClick={() => pageRefs.current[Math.min(pages.length - 1, currentPage)]?.scrollIntoView({ behavior: "smooth", block: "start" })}
          >
            ›
          </button>
        </span>
        <button type="button" className="thumb-toggle" onClick={() => setThumbnailsOpen((value) => !value)}>
          {thumbnailsOpen ? "Sayfaları gizle" : "Sayfalar"}
        </button>
        <span>{counts.words} kelime · {counts.characters} karakter</span>
        <span>{Math.round(zoom * 100)}%</span>
        {issues.length > 0 && (
          <details className="status-warnings">
            <summary>{issues.length} uyarı</summary>
            <ul>{issues.slice(0, 30).map((issue, index) => <li key={index}>{issue}</li>)}</ul>
          </details>
        )}
        <span className="statusbar-spacer" />
        {draftStatus !== "off" && (
          <span className={`draft-status draft-${draftStatus}`}>
            {draftStatus === "saved"
              ? "Taslak kaydedildi"
              : draftStatus === "too-large"
                ? "Taslak çok büyük"
                : "Taslak kaydedilemedi"}
          </span>
        )}
        <span className="statusbar-hint">Metni sayfada düzenleyin · Enter yeni paragraf</span>
        <span>Yerel · tarayıcıda</span>
      </div>
    </div>
  );
}
