import { useMemo, useState, type ChangeEvent, type CSSProperties, type ReactNode } from "react";
import { addParagraph, createDocument, type TextAlignment } from "@udf-js/core";
import { writeUdf } from "@udf-js/writer";
import {
  analyzeOfficialLetter,
  extractUdfPagePreview,
  extractUdfPlainText,
  readUdf,
  writeOriginalUdf,
  type OfficialLetterAnalysis,
  type UdfPagePreview,
  type UdfPreviewBlock,
  type UdfPreviewInline,
  type UdfPlainTextResult,
  type UdfReadResult,
  type UdfTextPoolEdit,
  inspectUdfSourcePreservation,
  writeUdfTextPoolEdits,
  insertUdfParagraph,
  removeUdfParagraph,
  insertUdfTableRow,
  removeUdfTableRow,
  insertUdfTableColumn,
  removeUdfTableColumn
} from "@udf-js/reader";

interface LoadedDocument {
  name: string;
  result: UdfReadResult;
}

type UdfXmlNode = UdfReadResult["xml"]["root"]["children"][number];
type UdfXmlElement = Extract<UdfXmlNode, { type: "element" }>;

function directXmlElements(parent: UdfXmlElement, name: string): UdfXmlElement[] {
  return parent.children.filter(
    (node): node is UdfXmlElement => node.type === "element" && node.name === name
  );
}

function buildTextPoolEdits(original: string, edited: string): UdfTextPoolEdit[] {
  const before = Array.from(original);
  const after = Array.from(edited);
  if (before.length === after.length && before.every((value, index) => value === after[index])) return [];

  // Exact LCS diff for modest edits. Large documents use a bounded one-hunk
  // prefix/suffix diff; the source writer still rejects unsafe range crossings.
  if (before.length * after.length <= 1_000_000 && before.length + after.length <= 5_000) {
    const rows = Array.from(
      { length: before.length + 1 },
      () => new Uint32Array(after.length + 1)
    );
    for (let i = before.length - 1; i >= 0; i -= 1) {
      const row = rows[i]!;
      const next = rows[i + 1]!;
      for (let j = after.length - 1; j >= 0; j -= 1) {
        row[j] = before[i] === after[j]
          ? 1 + next[j + 1]!
          : Math.max(next[j]!, row[j + 1]!);
      }
    }

    const edits: UdfTextPoolEdit[] = [];
    let i = 0;
    let j = 0;
    while (i < before.length || j < after.length) {
      if (i < before.length && j < after.length && before[i] === after[j]) {
        i += 1;
        j += 1;
        continue;
      }

      const startOffset = i;
      let deleteLength = 0;
      const inserted: string[] = [];
      while (
        i < before.length || j < after.length
      ) {
        if (i < before.length && j < after.length && before[i] === after[j]) break;
        const shouldInsert = j < after.length && (
          i >= before.length || rows[i]![j + 1]! >= rows[i + 1]![j]!
        );
        if (shouldInsert) inserted.push(after[j++]!);
        else {
          deleteLength += 1;
          i += 1;
        }
      }
      edits.push({ startOffset, deleteLength, text: inserted.join("") });
    }
    return edits;
  }

  let prefix = 0;
  while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]) {
    prefix += 1;
  }
  let suffix = 0;
  while (
    suffix < before.length - prefix &&
    suffix < after.length - prefix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  return [{
    startOffset: prefix,
    deleteLength: before.length - prefix - suffix,
    text: after.slice(prefix, after.length - suffix).join("")
  }];
}

function previewParagraphStyle(block: Extract<UdfPreviewBlock, { type: "paragraph" }>): CSSProperties {
  const style: CSSProperties = {};
  if (block.alignment) style.textAlign = block.alignment;
  if (block.leftIndentPt !== undefined) style.marginLeft = `${block.leftIndentPt}pt`;
  if (block.rightIndentPt !== undefined) style.marginRight = `${block.rightIndentPt}pt`;
  if (block.firstLineIndentPt !== undefined) style.textIndent = `${block.firstLineIndentPt}pt`;
  if (block.lineSpacing !== undefined) style.lineHeight = 1 + block.lineSpacing;
  if (block.spaceBeforePt !== undefined) style.marginTop = `${block.spaceBeforePt}pt`;
  if (block.spaceAfterPt !== undefined) style.marginBottom = `${block.spaceAfterPt}pt`;
  return style;
}

function renderPreviewInline(run: UdfPreviewInline, key: string): ReactNode {
  if (run.type === "image") {
    return (
      <figure
        className="udf-preview-image"
        key={key}
        style={{
          width: run.widthPt ? `${run.widthPt}pt` : undefined,
          height: run.heightPt ? `${run.heightPt}pt` : undefined
        }}
      >
        {run.dataUrl ? (
          <img
            src={run.dataUrl}
            alt={run.alt}
            loading="lazy"
            style={{
              width: run.widthPt ? `${run.widthPt}pt` : undefined,
              height: run.heightPt ? `${run.heightPt}pt` : undefined
            }}
          />
        ) : (
          <span>{run.alt}</span>
        )}
      </figure>
    );
  }

  if (run.type === "tab") {
    return <span key={key} className="udf-preview-tab" style={{ whiteSpace: "pre" }}>{run.text}</span>;
  }

  const style: CSSProperties = {};
  if (run.marks.fontFamily) style.fontFamily = run.marks.fontFamily;
  if (run.marks.fontSizePt) style.fontSize = `${run.marks.fontSizePt}pt`;
  if (run.marks.foreground) style.color = run.marks.foreground;
  if (run.marks.background) style.backgroundColor = run.marks.background;

  let node: ReactNode = run.text;
  if (run.marks.subscript) node = <sub>{node}</sub>;
  if (run.marks.superscript) node = <sup>{node}</sup>;
  if (run.marks.strikethrough) node = <s>{node}</s>;
  if (run.marks.underline) node = <u>{node}</u>;
  if (run.marks.italic) node = <em>{node}</em>;
  if (run.marks.bold) node = <strong>{node}</strong>;

  return <span key={key} style={style}>{node}</span>;
}

function renderPreviewBlocks(blocks: UdfPreviewBlock[], prefix: string): ReactNode {
  return blocks.map((block, index) => {
    const key = `${prefix}-${block.type}-${index}`;
    switch (block.type) {
      case "paragraph":
        return (
          <p
            className="udf-preview-paragraph"
            data-alignment-code={block.alignmentCode}
            style={previewParagraphStyle(block)}
            key={key}
          >
            {block.listMarker && <span className="udf-preview-list-marker">{block.listMarker}</span>}
            {block.runs.map((run, runIndex) => renderPreviewInline(run, `${key}-run-${runIndex}`))}
          </p>
        );
      case "table":
        return (
          <table className="udf-preview-table" key={key}>
            {block.columnWidthsPt && (
              <colgroup>
                {block.columnWidthsPt.map((width, columnIndex) => (
                  <col key={`${key}-column-${columnIndex}`} style={{ width: `${width}pt` }} />
                ))}
              </colgroup>
            )}
            <tbody>
              {block.rows.map((row, rowIndex) => (
                <tr
                  key={`${key}-row-${rowIndex}`}
                  style={row.heightPt !== undefined && row.heightPt > 0 ? { height: `${row.heightPt}pt` } : undefined}
                >
                  {row.cells.map((cell, cellIndex) => (
                    <td
                      key={`${key}-cell-${cellIndex}`}
                      colSpan={cell.colSpan}
                      rowSpan={cell.rowSpan}
                      style={{
                        verticalAlign: cell.verticalAlign,
                        backgroundColor: cell.backgroundColor,
                        borderTop: cell.borderTop,
                        borderRight: cell.borderRight,
                        borderBottom: cell.borderBottom,
                        borderLeft: cell.borderLeft
                      }}
                    >
                      {renderPreviewBlocks(cell.blocks, `${key}-cell-${cellIndex}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        );
      case "image":
        return (
          <figure className="udf-preview-image udf-preview-image-block" key={key}>
            {block.dataUrl ? (
              <img
                src={block.dataUrl}
                alt={block.alt}
                loading="lazy"
                style={{
                  width: block.widthPt ? `${block.widthPt}pt` : undefined,
                  height: block.heightPt ? `${block.heightPt}pt` : undefined
                }}
              />
            ) : (
              <span>{block.alt}</span>
            )}
          </figure>
        );
      case "pageBreak":
        return <div className="udf-preview-inner-page-break" key={key}>Sayfa sonu</div>;
    }
  });
}

export default function App() {
  const [loaded, setLoaded] = useState<LoadedDocument | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const [sourceTextDraft, setSourceTextDraft] = useState("");
  const [sourcePatchSaving, setSourcePatchSaving] = useState(false);
  const [sourcePatchMessage, setSourcePatchMessage] = useState<string | null>(null);
  const [sourcePatchError, setSourcePatchError] = useState<string | null>(null);
  const [newParagraphText, setNewParagraphText] = useState("");
  const [paragraphToRemove, setParagraphToRemove] = useState("0");
  const [tableToEdit, setTableToEdit] = useState("0");
  const [tableRowToEdit, setTableRowToEdit] = useState("0");
  const [tableColumnToEdit, setTableColumnToEdit] = useState("0");
  const [structureMessage, setStructureMessage] = useState<string | null>(null);
  const [structureError, setStructureError] = useState<string | null>(null);
  const [structureSaving, setStructureSaving] = useState(false);
  const [draftName, setDraftName] = useState("yeni-belge");
  const [draftText, setDraftText] = useState("T.C.\n\nBelge metni buraya yazılır.");
  const [draftOrientation, setDraftOrientation] = useState<"portrait" | "landscape">("portrait");
  const [draftAlignment, setDraftAlignment] = useState<TextAlignment>("left");
  const [generating, setGenerating] = useState(false);
  const [draftMessage, setDraftMessage] = useState<string | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);

  const plainText: UdfPlainTextResult | null = useMemo(
    () => loaded ? extractUdfPlainText(loaded.result) : null,
    [loaded]
  );
  const letterAnalysis: OfficialLetterAnalysis | null = useMemo(
    () => plainText ? analyzeOfficialLetter(plainText.text) : null,
    [plainText]
  );
  const pagePreview: UdfPagePreview | null = useMemo(
    () => loaded ? extractUdfPagePreview(loaded.result) : null,
    [loaded]
  );
  const sourceInventory = useMemo(
    () => loaded ? inspectUdfSourcePreservation(loaded.result) : null,
    [loaded]
  );
  const sourceTextPoolHasCarriageReturns = (loaded?.result.contentTextPool ?? "").includes("\r");
  const directBodyParagraphCount = useMemo(() => {
    const elements = loaded?.result.xml.root.children.find(
      (node): node is UdfXmlElement => node.type === "element" && node.name === "elements"
    );
    return elements ? directXmlElements(elements, "paragraph").length : 0;
  }, [loaded]);
  const directBodyTables = useMemo(() => {
    const elements = loaded?.result.xml.root.children.find(
      (node): node is UdfXmlElement => node.type === "element" && node.name === "elements"
    );
    return elements ? directXmlElements(elements, "table") : [];
  }, [loaded]);
  const selectedSourceTable = directBodyTables[Number(tableToEdit)];
  const directTableRows = selectedSourceTable
    ? directXmlElements(selectedSourceTable, "row")
    : [];
  const firstTableRow = directTableRows[0];
  const directTableColumnCount = firstTableRow
    ? directXmlElements(firstTableRow, "cell").length
    : 0;
  const canStructureSource = Boolean(
    sourceInventory?.canPatchTextPoolSafely &&
    sourceInventory.reindexLimitations.every((limitation) =>
      limitation.startsWith("No startOffset/length text references")
    )
  );

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    setReading(true);
    setError(null);
    setLoaded(null);
    setCopyStatus(null);
    setSourceTextDraft("");
    setSourcePatchMessage(null);
    setSourcePatchError(null);
    setNewParagraphText("");
    setParagraphToRemove("0");
    setTableToEdit("0");
    setTableRowToEdit("0");
    setTableColumnToEdit("0");
    setStructureMessage(null);
    setStructureError(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const result = readUdf(bytes);
      setSourceTextDraft(result.contentTextPool ?? "");
      setLoaded({ name: file.name, result });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Dosya okunamadı.");
      setSourceTextDraft("");
    } finally {
      setReading(false);
      input.value = "";
    }
  }

  function downloadOriginal() {
    if (!loaded) return;
    const bytes = writeOriginalUdf(loaded.result);
    const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
      type: "application/octet-stream"
    });
    const url = URL.createObjectURL(blob);
    const link = window.document.createElement("a");
    link.href = url;
    link.download = loaded.name.toLowerCase().endsWith(".udf")
      ? loaded.name.replace(/\.udf$/iu, "-original.udf")
      : "belge-original.udf";
    window.document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function downloadStructuredSource(bytes: Uint8Array, suffix: string) {
    if (!loaded) return;
    const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
      type: "application/octet-stream"
    });
    const url = URL.createObjectURL(blob);
    const link = window.document.createElement("a");
    const safeName = loaded.name.replace(/\.udf$/iu, "").replace(/[\\/:*?"<>|]+/gu, "-") || "belge";
    link.href = url;
    link.download = safeName + suffix + ".udf";
    window.document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function addSourceParagraph() {
    if (!loaded) return;
    setStructureSaving(true);
    setStructureMessage(null);
    setStructureError(null);
    try {
      const bytes = insertUdfParagraph(loaded.result, newParagraphText);
      downloadStructuredSource(bytes, "-paragraf-eklendi");
      setStructureMessage("Yeni gövde paragrafı kaynak XML korunarak eklendi. Sonraki yapısal işlem için indirilen dosyayı yeniden açın.");
    } catch (cause) {
      setStructureError(cause instanceof Error ? cause.message : "Paragraf eklenemedi.");
    } finally {
      setStructureSaving(false);
    }
  }

  function removeSourceParagraph() {
    if (!loaded) return;
    setStructureSaving(true);
    setStructureMessage(null);
    setStructureError(null);
    try {
      const index = Number(paragraphToRemove);
      const bytes = removeUdfParagraph(loaded.result, index);
      downloadStructuredSource(bytes, "-paragraf-silindi");
      setStructureMessage("Seçili doğrudan gövde paragrafı ve ona ait metin aralığı kaldırıldı. Sonraki işlem için indirilen dosyayı yeniden açın.");
    } catch (cause) {
      setStructureError(cause instanceof Error ? cause.message : "Paragraf silinemedi.");
    } finally {
      setStructureSaving(false);
    }
  }

  function runTableStructureEdit(
    operation: () => Uint8Array,
    suffix: string,
    successMessage: string,
    fallbackError: string
  ) {
    if (!loaded) return;
    setStructureSaving(true);
    setStructureMessage(null);
    setStructureError(null);
    try {
      const bytes = operation();
      downloadStructuredSource(bytes, suffix);
      setStructureMessage(successMessage + " Sonraki işlem için indirilen dosyayı yeniden açın.");
    } catch (cause) {
      setStructureError(cause instanceof Error ? cause.message : fallbackError);
    } finally {
      setStructureSaving(false);
    }
  }

  function addSourceTableRow() {
    runTableStructureEdit(
      () => insertUdfTableRow(loaded!.result, {
        tableIndex: Number(tableToEdit),
        afterRowIndex: Number(tableRowToEdit)
      }),
      "-satir-eklendi",
      "Seçili tablonun altına, aynı hücre düzeninde boş bir satır eklendi.",
      "Tablo satırı eklenemedi."
    );
  }

  function removeSourceTableRow() {
    runTableStructureEdit(
      () => removeUdfTableRow(loaded!.result, {
        tableIndex: Number(tableToEdit),
        rowIndex: Number(tableRowToEdit)
      }),
      "-satir-silindi",
      "Seçili tablo satırı ve ona ait metin aralıkları kaldırıldı.",
      "Tablo satırı silinemedi."
    );
  }

  function addSourceTableColumn() {
    runTableStructureEdit(
      () => insertUdfTableColumn(loaded!.result, {
        tableIndex: Number(tableToEdit),
        afterCellIndex: Number(tableColumnToEdit)
      }),
      "-sutun-eklendi",
      "Seçili sütunun sağına tüm satırlarda boş hücreler eklendi.",
      "Tablo sütunu eklenemedi."
    );
  }

  function removeSourceTableColumn() {
    runTableStructureEdit(
      () => removeUdfTableColumn(loaded!.result, {
        tableIndex: Number(tableToEdit),
        cellIndex: Number(tableColumnToEdit)
      }),
      "-sutun-silindi",
      "Seçili sütun tüm satırlardan ve ona ait metin aralıklarından kaldırıldı.",
      "Tablo sütunu silinemedi."
    );
  }

  function downloadSourcePatchedUdf() {
    if (!loaded || !sourceInventory?.canPatchTextPoolSafely) return;
    setSourcePatchSaving(true);
    setSourcePatchMessage(null);
    setSourcePatchError(null);
    try {
      const originalPool = loaded.result.contentTextPool ?? "";
      const edits = buildTextPoolEdits(originalPool, sourceTextDraft);
      const bytes = writeUdfTextPoolEdits(loaded.result, edits);
      const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
        type: "application/octet-stream"
      });
      const url = URL.createObjectURL(blob);
      const link = window.document.createElement("a");
      const safeName = loaded.name.replace(/\.udf$/iu, "").replace(/[\\/:*?"<>|]+/gu, "-") || "belge";
      link.href = url;
      link.download = safeName + "-duzenlenmis.udf";
      window.document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setSourcePatchMessage(
        edits.length === 0
          ? "Metinde değişiklik yok; özgün UDF baytları indirildi."
          : edits.length + " ekleme/silme/değiştirme işlemi kaynak XML ve metin aralıkları korunarak uygulandı."
      );
    } catch (cause) {
      setSourcePatchError(cause instanceof Error ? cause.message : "Kaynak korumalı düzenleme uygulanamadı.");
    } finally {
      setSourcePatchSaving(false);
    }
  }

  async function downloadDraftUdf() {
    setGenerating(true);
    setDraftMessage(null);
    setDraftError(null);
    try {
      const draft = createDocument({ page: { orientation: draftOrientation } });
      const lines = draftText.replace(/\r\n?/gu, "\n").split("\n");
      for (const line of lines) {
        addParagraph(draft, line, { alignment: draftAlignment });
      }
      const bytes = await writeUdf(draft);
      const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
        type: "application/octet-stream"
      });
      const url = URL.createObjectURL(blob);
      const link = window.document.createElement("a");
      const safeName = draftName.trim().replace(/[\\/:*?"<>|]+/gu, "-").replace(/\.udf$/iu, "") || "yeni-belge";
      link.href = url;
      link.download = safeName + ".udf";
      window.document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setDraftMessage("Yeni UDF dosyası oluşturuldu ve indirilmeye hazırlandı. Açık belge değiştirilmedi.");
    } catch (cause) {
      setDraftError(cause instanceof Error ? cause.message : "Yeni UDF dosyası oluşturulamadı.");
    } finally {
      setGenerating(false);
    }
  }

  async function copyPlainText() {
    const value = plainText?.text;
    if (!value) return;
    try {
      await window.navigator.clipboard.writeText(value);
      setCopyStatus("Düz metin panoya kopyalandı.");
    } catch {
      setCopyStatus("Tarayıcı panoya kopyalamaya izin vermedi; metni seçip kopyalayabilirsiniz.");
    }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="../" aria-label="UDF-JS ana sayfa">
          <span className="brand-mark">U</span>
          <span>UDF-JS</span>
        </a>
        <span className="topbar-caption">UDF Reader · Basic Writer</span>
        <a className="home-link" href="../">Proje sayfası</a>
      </header>

      <section className="intro">
        <div>
          <p className="eyebrow">YEREL DOSYA İNCELEME</p>
          <h1>UDF Belge Aracı</h1>
          <p className="lead">
            UDF dosyalarını tarayıcıda inceleyin veya metinden yeni bir A4 UDF belgesi oluşturun.
            Açılan dosyanın kaynak XML'i ve özgün arşiv baytları korunur.
          </p>
        </div>
        <span className="status">Reader + Writer · Deneysel</span>
      </section>

      <section className="notice" role="note">
        <strong>Önemli:</strong> Dosyalar tarayıcıda işlenir, sunucuya yüklenmez. Metin ekleme/silme
        ile sınırlı doğrudan gövde paragrafı işlemleri desteklenir; tablo, üstbilgi ve altbilgi
        yapısına müdahale edilmez. Belirsiz kaynak aralıkları işlemi durdurur.
      </section>

      <section className="panel new-document-panel" aria-label="Yeni UDF belgesi oluştur">
        <div className="panel-heading">
          <div>
            <h2>Yeni UDF oluştur</h2>
            <p>Her satır ayrı paragraf olur. Bu araç, açık bir UDF dosyasını değiştirmez.</p>
          </div>
          <span className="panel-tag">A4 · UDF 1.8</span>
        </div>
        <div className="draft-form">
          <label className="draft-field">
            <span>Dosya adı</span>
            <input
              type="text"
              value={draftName}
              onChange={(event) => setDraftName(event.currentTarget.value)}
              maxLength={100}
              spellCheck={false}
            />
          </label>
          <label className="draft-field">
            <span>Sayfa yönü</span>
            <select value={draftOrientation} onChange={(event) => setDraftOrientation(event.currentTarget.value as "portrait" | "landscape")}>
              <option value="portrait">Dikey A4</option>
              <option value="landscape">Yatay A4</option>
            </select>
          </label>
          <label className="draft-field">
            <span>Paragraf hizası</span>
            <select value={draftAlignment} onChange={(event) => setDraftAlignment(event.currentTarget.value as TextAlignment)}>
              <option value="left">Sola hizalı</option>
              <option value="center">Ortalanmış</option>
              <option value="right">Sağa hizalı</option>
              <option value="justify">İki yana yaslı</option>
            </select>
          </label>
          <label className="draft-field draft-text-field">
            <span>Belge metni</span>
            <textarea
              className="draft-textarea"
              value={draftText}
              onChange={(event) => setDraftText(event.currentTarget.value)}
              rows={8}
              spellCheck
              placeholder="Belge metnini buraya yazın. Her satır yeni paragraf olur."
            />
          </label>
        </div>
        <div className="draft-actions">
          <button type="button" className="download-button" onClick={downloadDraftUdf} disabled={generating}>
            {generating ? "UDF oluşturuluyor…" : "Yeni UDF oluştur ve indir"}
          </button>
          <span className="draft-hint">Çıktı: {(draftName.trim().replace(/[\\/:*?"<>|]+/gu, "-").replace(/\\.udf$/iu, "") || "yeni-belge") + ".udf"} · mevcut dosyadan bağımsız</span>
        </div>
        {draftMessage && <p className="draft-message" role="status">{draftMessage}</p>}
        {draftError && <p className="draft-error" role="alert">{draftError}</p>}
      </section>

      <section className="reader-toolbar" aria-label="Dosya işlemleri">
        <label className="file-button">
          <span>{reading ? "Dosya okunuyor…" : "UDF dosyası aç"}</span>
          <input type="file" accept=".udf,application/zip,application/octet-stream" onChange={handleFileChange} disabled={reading} />
        </label>
        <button type="button" className="download-button" onClick={downloadOriginal} disabled={!loaded}>
          Özgün UDF dosyasını indir
        </button>
        {loaded && <span className="loaded-file" title={loaded.name}>{loaded.name}</span>}
      </section>

      {error && <section className="error-banner" role="alert"><strong>Dosya açılamadı:</strong> {error}</section>}

      {loaded ? (
        <>
          <section className="metadata-grid" aria-label="Belge bilgileri">
            <article className="metadata-card">
              <span className="metadata-label">Format kimliği</span>
              <strong>{loaded.result.formatId ?? "Belirtilmemiş"}</strong>
            </article>
            <article className="metadata-card">
              <span className="metadata-label">Arşiv girdisi</span>
              <strong>{loaded.result.entryInfo.length}</strong>
            </article>
            <article className="metadata-card">
              <span className="metadata-label">Metin havuzu</span>
              <strong>{loaded.result.contentTextPool === undefined ? "Yok" : "Bulundu"}</strong>
            </article>
          </section>

          {sourceInventory && (
            <section className="panel source-edit-panel" aria-label="Kaynak korumalı metin düzenleme">
              <div className="panel-heading">
                <div>
                  <h2>Kaynak korumalı metin düzenleme</h2>
                  <p>Metin ekleme/silme sonrasında kaynak aralıklarını günceller; paragraf ve tablo XML yapısını yeniden oluşturmaz.</p>
                </div>
                <span className="panel-tag">{sourceInventory.canPatchTextPoolSafely ? "KAYNAK YAMASI UYGUN" : "YALNIZCA OKUMA"}</span>
              </div>
              {sourceInventory.canReindexTextPoolSafely &&
              sourceInventory.textPoolLengthCodePoints <= 250000 &&
              !sourceTextPoolHasCarriageReturns ? (
                <>
                  <div className="draft-form">
                    <label className="draft-field draft-text-field">
                      <span>Metin havuzu · {sourceInventory.textPoolLengthCodePoints.toLocaleString("tr-TR")} Unicode karakter</span>
                      <textarea
                        className="draft-textarea"
                        value={sourceTextDraft}
                        onChange={(event) => {
                          setSourceTextDraft(event.currentTarget.value);
                          setSourcePatchMessage(null);
                          setSourcePatchError(null);
                        }}
                        rows={12}
                        spellCheck
                      />
                    </label>
                  </div>
                  <div className="draft-actions">
                    <button
                      type="button"
                      className="download-button"
                      onClick={downloadSourcePatchedUdf}
                      disabled={sourcePatchSaving || sourceTextDraft === (loaded.result.contentTextPool ?? "")}
                    >
                      {sourcePatchSaving ? "Kaynak korunarak kaydediliyor…" : "Düzenlenmiş UDF indir"}
                    </button>
                    <span className="draft-hint">Ekleme ve silme desteklenir. Bir değişiklik birden fazla kaynak aralığını keserse güvenlik nedeniyle kaydetme reddedilir.</span>
                  </div>
                  {sourcePatchMessage && <p className="draft-message" role="status">{sourcePatchMessage}</p>}
                  {sourcePatchError && <p className="draft-error" role="alert">{sourcePatchError}</p>}
                </>
              ) : (
                <div className="draft-form">
                  <p className="draft-hint">
                    {sourceInventory.textPoolLengthCodePoints > 250000
                      ? "Metin havuzu tarayıcı düzenleme alanı için 250.000 karakter sınırını aşıyor."
                      : sourceTextPoolHasCarriageReturns
                        ? "Kaynak metin CR karakterleri içeriyor. Tarayıcı metin alanı satır sonlarını normalize edebildiğinden bu dosya burada düzenlenemez."
                        : sourceInventory.reindexLimitations.join(" ") || "Kaynak aralıkları güvenli biçimde yeniden indekslenemiyor."}
                  </p>
                </div>
              )}
              <p className="draft-hint" style={{ padding: "0 20px 16px" }}>
                {sourceInventory.opaqueArchiveEntries.length.toLocaleString("tr-TR")} opak ZIP girdisi içerik baytları düzeyinde korunur.
                ZIP sıkıştırma akışı ve arşiv zaman damgaları yeniden oluşturulur.
              </p>
            </section>
          )}
          <section className="panel source-structure-panel" aria-label="Gövde paragrafı işlemleri">
            <div className="panel-heading">
              <div>
                <h2>Gövde paragrafı işlemleri</h2>
                <p>Yalnızca <code>&lt;elements&gt;</code> altındaki doğrudan paragraf düğümleri hedeflenir; tablolar, üstbilgi ve altbilgi değiştirilmez.</p>
              </div>
              <span className="panel-tag">KAYNAK YAMASI</span>
            </div>
            <div className="draft-form source-structure-form">
              <label className="draft-field">
                <span>Yeni paragraf metni</span>
                <input
                  type="text"
                  value={newParagraphText}
                  onChange={(event) => {
                    setNewParagraphText(event.currentTarget.value);
                    setStructureMessage(null);
                    setStructureError(null);
                  }}
                  maxLength={5000}
                  placeholder="Yeni paragraf"
                />
              </label>
              <div className="draft-field source-structure-action">
                <span>Gövde sonuna ekle</span>
                <button
                  type="button"
                  className="download-button"
                  onClick={addSourceParagraph}
                  disabled={!newParagraphText.trim() || structureSaving || !canStructureSource}
                >
                  {structureSaving ? "İşleniyor…" : "Paragraf ekle ve indir"}
                </button>
              </div>
              <label className="draft-field">
                <span>Silinecek paragraf · {directBodyParagraphCount} adet</span>
                <select
                  value={paragraphToRemove}
                  onChange={(event) => {
                    setParagraphToRemove(event.currentTarget.value);
                    setStructureMessage(null);
                    setStructureError(null);
                  }}
                  disabled={directBodyParagraphCount === 0 || structureSaving}
                >
                  {Array.from({ length: directBodyParagraphCount }, (_, index) => (
                    <option key={index} value={String(index)}>
                      Paragraf {index + 1}
                    </option>
                  ))}
                </select>
              </label>
              <div className="draft-field source-structure-action">
                <span>Seçili paragrafı sil</span>
                <button
                  type="button"
                  className="download-button"
                  onClick={removeSourceParagraph}
                  disabled={directBodyParagraphCount === 0 || structureSaving || !canStructureSource}
                >
                  Paragrafı sil ve indir
                </button>
              </div>
            </div>
            <p className="draft-hint" style={{ padding: "0 20px 14px" }}>
              Paragraf silme; metin aralığı kesintisiz ve yalnızca o paragrafa ait olduğunda yapılır. Her işlem yeni bir UDF indirir; birden fazla işlem için indirilen dosyayı yeniden açın.
            </p>
            {structureMessage && <p className="draft-message" role="status">{structureMessage}</p>}
            {structureError && <p className="draft-error" role="alert">{structureError}</p>}
          </section>
          <section className="panel source-structure-panel" aria-label="Tablo satır ve sütun işlemleri">
            <div className="panel-heading">
              <div>
                <h2>Tablo satır ve sütun işlemleri</h2>
                <p>Yalnızca <code>&lt;elements&gt;</code> altındaki doğrudan tablolar hedeflenir. Yeni hücreler boş paragraf ve kaynak metin aralığıyla eklenir.</p>
              </div>
              <span className="panel-tag">KAYNAK YAMASI</span>
            </div>
            {directBodyTables.length > 0 ? (
              <div className="draft-form source-table-form">
                <label className="draft-field">
                  <span>Tablo · {directBodyTables.length} adet</span>
                  <select
                    value={tableToEdit}
                    onChange={(event) => {
                      setTableToEdit(event.currentTarget.value);
                      setTableRowToEdit("0");
                      setTableColumnToEdit("0");
                      setStructureMessage(null);
                      setStructureError(null);
                    }}
                    disabled={structureSaving}
                  >
                    {directBodyTables.map((_, index) => (
                      <option key={index} value={String(index)}>Tablo {index + 1}</option>
                    ))}
                  </select>
                </label>
                <label className="draft-field">
                  <span>Satır · {directTableRows.length} adet</span>
                  <select
                    value={tableRowToEdit}
                    onChange={(event) => {
                      setTableRowToEdit(event.currentTarget.value);
                      setStructureMessage(null);
                      setStructureError(null);
                    }}
                    disabled={directTableRows.length === 0 || structureSaving}
                  >
                    {directTableRows.map((_, index) => (
                      <option key={index} value={String(index)}>Satır {index + 1}</option>
                    ))}
                  </select>
                </label>
                <div className="draft-field source-structure-action">
                  <span>Seçili satırın arkasına ekle</span>
                  <button type="button" className="download-button" onClick={addSourceTableRow}
                    disabled={!canStructureSource || directTableRows.length === 0 || structureSaving}>
                    Satır ekle ve indir
                  </button>
                </div>
                <div className="draft-field source-structure-action">
                  <span>Seçili satırı kaldır</span>
                  <button type="button" className="download-button" onClick={removeSourceTableRow}
                    disabled={!canStructureSource || directTableRows.length <= 1 || structureSaving}>
                    Satırı sil ve indir
                  </button>
                </div>
                <label className="draft-field">
                  <span>Sütun · {directTableColumnCount} adet</span>
                  <select
                    value={tableColumnToEdit}
                    onChange={(event) => {
                      setTableColumnToEdit(event.currentTarget.value);
                      setStructureMessage(null);
                      setStructureError(null);
                    }}
                    disabled={directTableColumnCount === 0 || structureSaving}
                  >
                    {Array.from({ length: directTableColumnCount }, (_, index) => (
                      <option key={index} value={String(index)}>Sütun {index + 1}</option>
                    ))}
                  </select>
                </label>
                <div className="draft-field source-structure-action">
                  <span>Seçili sütunun sağına ekle</span>
                  <button type="button" className="download-button" onClick={addSourceTableColumn}
                    disabled={!canStructureSource || directTableColumnCount === 0 || structureSaving}>
                    Sütun ekle ve indir
                  </button>
                </div>
                <div className="draft-field source-structure-action">
                  <span>Seçili sütunu kaldır</span>
                  <button type="button" className="download-button" onClick={removeSourceTableColumn}
                    disabled={!canStructureSource || directTableColumnCount <= 1 || structureSaving}>
                    Sütunu sil ve indir
                  </button>
                </div>
              </div>
            ) : (
              <p className="draft-hint" style={{ padding: "18px 20px" }}>
                Bu belgede <code>&lt;elements&gt;</code> altında doğrudan düzenlenebilir tablo bulunamadı.
              </p>
            )}
            <p className="draft-hint" style={{ padding: "0 20px 14px" }}>
              Birleşik hücreler, açık sütun genişlikleri ve metin aralığı paylaşımı gibi belirsiz yapılar reddedilir. Sütun işlemleri tüm satırlara uygulanır; her işlem yeni UDF indirir.
            </p>
            {structureMessage && <p className="draft-message" role="status">{structureMessage}</p>}
            {structureError && <p className="draft-error" role="alert">{structureError}</p>}
          </section>
          {loaded.result.warnings.map((warning) => (
            <section className="warning-banner" role="status" key={warning}>{warning}</section>
          ))}
          {plainText?.warnings.map((warning) => (
            <section className="warning-banner" role="status" key={warning}>{warning}</section>
          ))}

          {letterAnalysis && (
            <section className="panel letter-analysis-panel" aria-label="Resmî yazı alanları analizi">
              <div className="panel-heading">
                <div>
                  <h2>Belge yapısı analizi</h2>
                  <p>Sayı, konu, muhatap, ilgi, gövde, imza, ek ve dağıtım alanları için yardımcı tespit.</p>
                </div>
                <span className={`panel-tag confidence-${letterAnalysis.confidence}`}>
                  {letterAnalysis.isLikelyOfficialLetter
                    ? `Üst yazı olasılığı · ${letterAnalysis.confidence === "high" ? "yüksek" : "orta"}`
                    : "Yapı kesinleşmedi"}
                </span>
              </div>
              {letterAnalysis.isLikelyOfficialLetter ? (
                <div className="letter-sections">
                  {letterAnalysis.sections.map((section, index) => (
                    <article
                      className={`letter-section letter-section-${section.kind}`}
                      key={`${section.kind}-${section.lineStart}-${index}`}
                    >
                      <div className="letter-section-heading">
                        <strong>{section.label}</strong>
                        <small>Satır {section.lineStart}{section.lineEnd !== section.lineStart ? `–${section.lineEnd}` : ""}</small>
                      </div>
                      <p>{section.text}</p>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="letter-analysis-note">
                  Bir resmî üst yazıyı doğrulayacak yeterli işaret bulunamadı. Metin, yanlış alanlara
                  ayrılmaması için aşağıda özgün okuma sırasıyla gösteriliyor.
                </p>
              )}
              {letterAnalysis.detectedSignals.length > 0 && (
                <p className="detected-signals">Tespit edilen işaretler: {letterAnalysis.detectedSignals.join(" · ")}</p>
              )}
              <ul className="letter-analysis-warnings">
                {letterAnalysis.warnings.map((warning) => <li key={warning}>{warning}</li>)}
              </ul>
            </section>
          )}

          {pagePreview && (
            <section className="panel page-preview-panel" aria-label="Belge sayfa önizlemesi">
              <div className="panel-heading">
                <div>
                  <h2>Sayfa görünümü</h2>
                  <p>Kaynak XML’de bulunan paragraf, biçim, tablo, görsel ve sayfa sonu yapısından oluşturulur.</p>
                </div>
                <span className="panel-tag">{pagePreview.pageGeometry.sizeLabel} · {pagePreview.pageGeometry.orientation === "landscape" ? "Yatay" : "Dikey"}</span>
              </div>
              <div className="page-preview-note">
                Tanınan A4 boyutu, yön, punto kenar boşlukları ve yaygın hizalama kodları uygulanır. Bilinmeyen
                sayfa boyutları ile bazı tablo, liste ve sayfa numarası ayrıntıları yaklaşık gösterilir; bu
                görünüm resmî çıktı veya UYAP Editör eşdeğeri değildir.
              </div>
              <div className="page-preview-viewport">
                {pagePreview.pages.map((page, index) => (
                  <article
                    className="udf-page"
                    key={`page-${index}`}
                    aria-label={`Önizleme sayfası ${index + 1}`}
                    style={{
                      width: `${pagePreview.pageGeometry.widthMm}mm`,
                      minHeight: `${pagePreview.pageGeometry.heightMm}mm`,
                      padding: `${pagePreview.pageGeometry.marginsPt.top}pt ${pagePreview.pageGeometry.marginsPt.right}pt ${pagePreview.pageGeometry.marginsPt.bottom}pt ${pagePreview.pageGeometry.marginsPt.left}pt`,
                      fontFamily: pagePreview.defaultMarks.fontFamily ?? "Times New Roman",
                      fontSize: pagePreview.defaultMarks.fontSizePt ? `${pagePreview.defaultMarks.fontSizePt}pt` : "11pt",
                      color: pagePreview.defaultMarks.foreground,
                      backgroundColor: pagePreview.defaultMarks.background,
                      fontWeight: pagePreview.defaultMarks.bold ? "bold" : undefined,
                      fontStyle: pagePreview.defaultMarks.italic ? "italic" : undefined
                    }}
                  >
                    {(pagePreview.header.length > 0 || Object.keys(pagePreview.headerAttributes).length > 0) && (
                      <header className="udf-page-header">
                        {renderPreviewBlocks(pagePreview.header, `page-${index}-header`)}
                        {pagePreview.headerAttributes["pageNumber-spec"] && (
                          <span className="udf-preview-page-field" data-spec={pagePreview.headerAttributes["pageNumber-spec"]}>
                            {pagePreview.headerAttributes["pageNumber-foreStr"] ?? ""}[Sayfa numarası]{pagePreview.headerAttributes["pageNumber-afterStr"] ?? ""}
                          </span>
                        )}
                      </header>
                    )}
                    <div className="udf-page-body">
                      {page.blocks.length > 0
                        ? renderPreviewBlocks(page.blocks, `page-${index}-body`)
                        : <p className="udf-page-empty">Bu sayfada görüntülenecek içerik bulunmuyor.</p>}
                    </div>
                    {(pagePreview.footer.length > 0 || Object.keys(pagePreview.footerAttributes).length > 0) && (
                      <footer className="udf-page-footer">
                        {renderPreviewBlocks(pagePreview.footer, `page-${index}-footer`)}
                        {pagePreview.footerAttributes["pageNumber-spec"] && (
                          <span className="udf-preview-page-field" data-spec={pagePreview.footerAttributes["pageNumber-spec"]}>
                            {pagePreview.footerAttributes["pageNumber-foreStr"] ?? ""}[Sayfa numarası]{pagePreview.footerAttributes["pageNumber-afterStr"] ?? ""}
                          </span>
                        )}
                      </footer>
                    )}
                    <span className="udf-preview-page-index">Önizleme {index + 1}</span>
                  </article>
                ))}
              </div>
              {pagePreview.warnings.map((warning) => (
                <p className="page-preview-warning" role="status" key={warning}>{warning}</p>
              ))}
              <details className="page-format-details">
                <summary>Kaynak sayfa ayarları (ham değerler)</summary>
                {Object.keys(pagePreview.pageFormat).length > 0 ? (
                  <dl>
                    {Object.entries(pagePreview.pageFormat).map(([key, value]) => (
                      <div key={key}><dt>{key}</dt><dd>{value}</dd></div>
                    ))}
                  </dl>
                ) : (
                  <p>Sayfa ayarı bulunamadı.</p>
                )}
              </details>
            </section>
          )}

          <section className="panel plain-text-panel">
            <div className="panel-heading">
              <div>
                <h2>Düzenli düz metin</h2>
                <p>Paragraf sırası korunur; tablo hücreleri ayraçlarla gösterilir.</p>
              </div>
              <div className="plain-text-actions">
                <span className="panel-tag">TEXT</span>
                <button type="button" className="copy-button" onClick={copyPlainText} disabled={!plainText?.text}>
                  Metni kopyala
                </button>
              </div>
            </div>
            {copyStatus && <p className="copy-status" role="status">{copyStatus}</p>}
            <pre className="plain-text-preview">
              {plainText?.text || "Bu belgede görüntülenecek bir metin bulunamadı. Kaynak XML bölümünden içeriği kontrol edebilirsiniz."}
            </pre>
          </section>

          <section className="workspace reader-workspace">
            <div className="panel">
              <div className="panel-heading">
                <div><h2>Arşiv içeriği</h2><p>Dosya adları ve açılmış veri boyutları.</p></div>
                <span className="panel-tag">ZIP</span>
              </div>
              <ul className="entries-list">
                {loaded.result.entryInfo.map((entry) => (
                  <li key={entry.path}>
                    <code>{entry.path}</code>
                    <span>{entry.size.toLocaleString("tr-TR")} bayt</span>
                  </li>
                ))}
              </ul>
            </div>

            <details className="panel source-details">
              <summary>
                <span><strong>Ham metin havuzu</strong><small>Offset ve uzunlukların referans verdiği kaynak metin.</small></span>
                <span className="panel-tag">CONTENT</span>
              </summary>
              <pre className="source-preview">{loaded.result.contentTextPool ?? "Metin havuzu bulunamadı."}</pre>
            </details>
          </section>

          <details className="panel xml-panel source-details">
            <summary>
              <span><strong>Özgün content.xml</strong><small>Kaynak XML, değiştirilmeden saklanır.</small></span>
              <span className="panel-tag">SOURCE</span>
            </summary>
            <pre className="source-preview xml-source">{loaded.result.originalContentXml}</pre>
          </details>
        </>
      ) : (
        <section className="empty-state">
          <div className="empty-icon">UDF</div>
          <h2>İncelemek için bir UDF dosyası seçin</h2>
          <p>Dosya bu tarayıcı oturumunda işlenir. Arşivin özgün baytları bellekte tutulur ve istenirse aynen indirilebilir.</p>
        </section>
      )}

      <footer className="footer">
        <span>UDF-JS · MIT lisanslı açık kaynak</span>
        <a href="https://github.com/azmisahin-gov/udf-js">GitHub deposu</a>
      </footer>
    </main>
  );
}
