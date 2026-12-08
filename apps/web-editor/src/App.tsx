import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { addParagraph, createDocument, type UdfDocument } from "@udf-js/core";
import {
  DRAFT_STORAGE_KEY,
  DraftTooLargeError,
  parseDraft,
  serializeDraft,
  type EditorDraft
} from "@udf-js/editor-adapter";
import { writeUdf } from "@udf-js/writer";
import type { PdfFontSet, PdfPagePlan } from "@udf-js/pdf";
import serifRegularUrl from "@udf-js/pdf/fonts/LiberationSerif-Regular.ttf?url";
import serifBoldUrl from "@udf-js/pdf/fonts/LiberationSerif-Bold.ttf?url";
import serifItalicUrl from "@udf-js/pdf/fonts/LiberationSerif-Italic.ttf?url";
import serifBoldItalicUrl from "@udf-js/pdf/fonts/LiberationSerif-BoldItalic.ttf?url";
import sansRegularUrl from "@udf-js/pdf/fonts/LiberationSans-Regular.ttf?url";
import sansBoldUrl from "@udf-js/pdf/fonts/LiberationSans-Bold.ttf?url";
import sansItalicUrl from "@udf-js/pdf/fonts/LiberationSans-Italic.ttf?url";
import sansBoldItalicUrl from "@udf-js/pdf/fonts/LiberationSans-BoldItalic.ttf?url";
import fallbackUrl from "@udf-js/pdf/fonts/Fallback.ttf?url";
import { convertUdfToDocument, readUdf } from "@udf-js/reader";
import type { DocumentTemplate } from "@udf-js/templates";
import EditorView, { type DraftStatus } from "./EditorView.js";
import ErrorBoundary from "./ErrorBoundary.js";
import TemplateGallery from "./TemplateGallery.js";
import { isInstallAvailable, promptInstall } from "./pwa.js";
import { buildSampleDocument } from "./sample.js";

const AUTOSAVE_DELAY_MS = 900;

/** Dış uygulamalardan belge aktarımı: ?import=<anahtar> veya #udf=<base64url>. */
function decodeBase64Url(value: string): string {
  const normalized = value.replace(/-/gu, "+").replace(/_/gu, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = window.atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new TextDecoder().decode(bytes);
}

function decodeBase64Bytes(value: string): Uint8Array {
  const normalized = value.replace(/-/gu, "+").replace(/_/gu, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = window.atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/** Bir UDF (zip) dosyasının başka uygulamadan aktarımı: ?importFile=<anahtar> veya #udffile=<base64url>. */
function readHandoffUdf(): { bytes: Uint8Array; fileName: string } | undefined {
  try {
    const key = new URLSearchParams(window.location.search).get("importFile");
    if (key) {
      const raw = window.localStorage.getItem(key);
      if (!raw) return undefined;
      window.localStorage.removeItem(key);
      const payload = JSON.parse(raw) as { fileName?: string; data?: string };
      if (!payload || typeof payload.data !== "string") return undefined;
      return { bytes: decodeBase64Bytes(payload.data), fileName: payload.fileName || "aktarilan-belge.udf" };
    }
    if (window.location.hash.startsWith("#udffile=")) {
      return { bytes: decodeBase64Bytes(window.location.hash.slice(10)), fileName: "aktarilan-belge.udf" };
    }
  } catch {
    /* bozuk aktarım sessizce yok sayılır */
  }
  return undefined;
}

function readHandoffDraft(): EditorDraft | undefined {
  try {
    const key = new URLSearchParams(window.location.search).get("import");
    if (key) {
      const raw = window.localStorage.getItem(key);
      if (raw) {
        window.localStorage.removeItem(key);
        const draft = parseDraft(raw);
        if (draft) return draft;
      }
    }
    if (window.location.hash.startsWith("#udf=")) {
      return parseDraft(decodeBase64Url(window.location.hash.slice(5)));
    }
  } catch {
    /* bozuk aktarım sessizce yok sayılır */
  }
  return undefined;
}

function blankDocument(): UdfDocument {
  const document = createDocument();
  addParagraph(document, "", { marks: { fontFamily: "Times New Roman", fontSize: 11 } });
  return document;
}

function downloadFile(bytes: Uint8Array, fileName: string, mediaType: string) {
  const blob = new Blob(
    [bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer],
    { type: mediaType }
  );
  const url = URL.createObjectURL(blob);
  const link = window.document.createElement("a");
  link.href = url;
  link.download = fileName;
  window.document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function downloadUdf(bytes: Uint8Array, fileName: string) {
  downloadFile(bytes, fileName.toLowerCase().endsWith(".udf") ? fileName : fileName + ".udf", "application/octet-stream");
}

const PDF_FONT_URLS: Record<keyof PdfFontSet, string> = {
  serifRegular: serifRegularUrl,
  serifBold: serifBoldUrl,
  serifItalic: serifItalicUrl,
  serifBoldItalic: serifBoldItalicUrl,
  sansRegular: sansRegularUrl,
  sansBold: sansBoldUrl,
  sansItalic: sansItalicUrl,
  sansBoldItalic: sansBoldItalicUrl,
  fallback: fallbackUrl
};

let pdfFontsPromise: Promise<PdfFontSet> | null = null;

async function loadPdfFonts(): Promise<PdfFontSet> {
  if (!pdfFontsPromise) {
    pdfFontsPromise = (async () => {
      const entries = await Promise.all(
        (Object.keys(PDF_FONT_URLS) as (keyof PdfFontSet)[]).map(async (key) => {
          const response = await fetch(PDF_FONT_URLS[key]);
          if (!response.ok) throw new Error(`PDF yazı tipi yüklenemedi (${response.status}).`);
          return [key, new Uint8Array(await response.arrayBuffer())] as const;
        })
      );
      return Object.fromEntries(entries) as unknown as PdfFontSet;
    })().catch((cause) => {
      pdfFontsPromise = null;
      throw cause;
    });
  }
  return pdfFontsPromise;
}

export default function App() {
  const [model, setModel] = useState<UdfDocument>(() => blankDocument());
  const [fileName, setFileName] = useState("yeni-belge.udf");
  const [issues, setIssues] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportingWord, setExportingWord] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [sourceEntries, setSourceEntries] = useState<Readonly<Record<string, Uint8Array>> | null>(null);
  const [draftAvailable, setDraftAvailable] = useState<EditorDraft | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const [draftStatus, setDraftStatus] = useState<DraftStatus>("off");
  const [updateReady, setUpdateReady] = useState(false);
  const [installAvailable, setInstallAvailable] = useState(() => isInstallAvailable());

  const modelRef = useRef(model);
  const pdfPlanRef = useRef<PdfPagePlan[] | null>(null);
  const fileNameRef = useRef(fileName);
  const draftReadyRef = useRef(draftReady);
  const autosaveTimer = useRef<number | null>(null);
  const originalBytesRef = useRef<Uint8Array | null>(null);
  const dirtyRef = useRef(false);
  modelRef.current = model;
  fileNameRef.current = fileName;

  useEffect(() => {
    draftReadyRef.current = draftReady;
  }, [draftReady]);

  const persistDraft = useCallback(() => {
    if (!draftReadyRef.current) return;
    try {
      const serialized = serializeDraft({
        version: 1,
        fileName: fileNameRef.current,
        savedAt: Date.now(),
        model: modelRef.current
      });
      window.localStorage.setItem(DRAFT_STORAGE_KEY, serialized);
      setDraftStatus("saved");
    } catch (cause) {
      setDraftStatus(cause instanceof DraftTooLargeError ? "too-large" : "error");
    }
  }, []);

  const scheduleAutosave = useCallback(() => {
    if (!draftReadyRef.current) return;
    if (autosaveTimer.current !== null) window.clearTimeout(autosaveTimer.current);
    autosaveTimer.current = window.setTimeout(() => {
      autosaveTimer.current = null;
      persistDraft();
    }, AUTOSAVE_DELAY_MS);
  }, [persistDraft]);

  const handleModelChange = useCallback(() => {
    dirtyRef.current = true;
    scheduleAutosave();
  }, [scheduleAutosave]);

  const clearDraft = useCallback(() => {
    if (autosaveTimer.current !== null) {
      window.clearTimeout(autosaveTimer.current);
      autosaveTimer.current = null;
    }
    window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    setDraftStatus("off");
  }, []);

  useEffect(() => {
    const handoffUdf = readHandoffUdf();
    if (handoffUdf) {
      const previous = window.localStorage.getItem(DRAFT_STORAGE_KEY);
      if (previous) window.localStorage.setItem(DRAFT_STORAGE_KEY + ":prev", previous);
      window.history.replaceState(null, "", window.location.pathname);
      void loadBytes(handoffUdf.bytes, handoffUdf.fileName).then(() => {
        setMessage("Başka bir uygulamadan aktarılan UDF açıldı: " + handoffUdf.fileName);
      });
      return;
    }
    const handoff = readHandoffDraft();
    if (handoff) {
      const existing = window.localStorage.getItem(DRAFT_STORAGE_KEY);
      if (existing) window.localStorage.setItem(DRAFT_STORAGE_KEY + ":prev", existing);
      setModel(handoff.model);
      setFileName(handoff.fileName);
      setDraftAvailable(null);
      setDraftReady(true);
      setMessage("Başka bir uygulamadan aktarılan belge açıldı: " + handoff.fileName);
      dirtyRef.current = true;
      window.history.replaceState(null, "", window.location.pathname);
      return;
    }
    const stored = parseDraft(window.localStorage.getItem(DRAFT_STORAGE_KEY));
    if (stored) setDraftAvailable(stored);
    else setDraftReady(true);
  }, []);

  useEffect(() => {
    const onUpdate = () => setUpdateReady(true);
    const onInstallReady = () => setInstallAvailable(true);
    const onInstallConsumed = () => setInstallAvailable(false);
    window.addEventListener("udf:update-ready", onUpdate);
    window.addEventListener("udf:install-ready", onInstallReady);
    window.addEventListener("udf:install-consumed", onInstallConsumed);
    return () => {
      window.removeEventListener("udf:update-ready", onUpdate);
      window.removeEventListener("udf:install-ready", onInstallReady);
      window.removeEventListener("udf:install-consumed", onInstallConsumed);
    };
  }, []);

  useEffect(() => {
    const flush = () => {
      if (autosaveTimer.current !== null) {
        window.clearTimeout(autosaveTimer.current);
        autosaveTimer.current = null;
        persistDraft();
      }
    };
    window.addEventListener("beforeunload", flush);
    return () => {
      window.removeEventListener("beforeunload", flush);
      flush();
    };
  }, [persistDraft]);

  function resetMessages() {
    setMessage(null);
    setError(null);
    setIssues([]);
  }

  function adoptNewDocument(document: UdfDocument, name: string) {
    resetMessages();
    setModel(document);
    setFileName(name);
    setSourceEntries(null);
    originalBytesRef.current = null;
    dirtyRef.current = false;
    setDraftAvailable(null);
    setDraftReady(true);
    clearDraft();
  }

  async function loadBytes(bytes: Uint8Array, name: string) {
    setLoading(true);
    resetMessages();
    try {
      const source = readUdf(bytes);
      const conversion = convertUdfToDocument(source, { allowLossy: true });
      if (!conversion.document) {
        setError(
          "Bu UDF düzenlenebilir modele dönüştürülemedi. Dosya açılmadı; lütfen farklı bir dosya deneyin."
        );
        return;
      }
      setModel(conversion.document);
      setIssues(conversion.issues.map((issue) => `${issue.code}: ${issue.message}`));
      setFileName(name.toLowerCase().endsWith(".udf") ? name : name + ".udf");
      // Keep archive entries such as documentproperties.xml so saving does not drop them.
      setSourceEntries(source.entries);
      originalBytesRef.current = source.originalBytes;
      dirtyRef.current = false;
      setDraftAvailable(null);
      setDraftReady(true);
      clearDraft();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Dosya okunamadı.");
    } finally {
      setLoading(false);
    }
  }

  async function openFile(file: File) {
    await loadBytes(new Uint8Array(await file.arrayBuffer()), file.name);
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      await openFile(file);
    } finally {
      input.value = "";
    }
  }

  function handleDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void openFile(file);
  }

  function openSample() {
    adoptNewDocument(buildSampleDocument(), "ornek-belge.udf");
  }

  function openTemplateGallery() {
    setTemplateOpen(true);
  }

  function selectTemplate(template: DocumentTemplate) {
    setTemplateOpen(false);
    adoptNewDocument(template.build(), template.id + ".udf");
  }

  function newDocument() {
    adoptNewDocument(blankDocument(), "yeni-belge.udf");
  }

  function restoreDraft() {
    if (!draftAvailable) return;
    resetMessages();
    setModel(draftAvailable.model);
    setFileName(draftAvailable.fileName);
    setSourceEntries(null);
    originalBytesRef.current = null;
    dirtyRef.current = true;
    setDraftAvailable(null);
    setDraftReady(true);
    setDraftStatus("saved");
  }

  function dismissDraft() {
    setDraftAvailable(null);
    setDraftReady(true);
    clearDraft();
  }

  async function save() {
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      // An unedited file is written back byte-for-byte so unknown XML and
      // archive metadata survive untouched.
      if (!dirtyRef.current && originalBytesRef.current) {
        downloadUdf(originalBytesRef.current, fileName);
        clearDraft();
        setMessage("Belge değiştirilmedi; özgün UDF baytları korunarak kaydedildi.");
        return;
      }

      const bytes = await writeUdf(model, {
        preserveUnknownXml: false,
        ...(sourceEntries ? { extraEntries: sourceEntries } : {})
      });
      downloadUdf(bytes, fileName);
      originalBytesRef.current = bytes;
      dirtyRef.current = false;
      clearDraft();
      setMessage("Belge UDF olarak kaydedildi. Resmî kullanımdan önce UYAP Editör’de doğrulayın.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Belge kaydedilemedi.");
    } finally {
      setSaving(false);
    }
  }

  async function exportPdf() {
    setExporting(true);
    setMessage(null);
    setError(null);
    try {
      const [{ writePdf }, fonts] = await Promise.all([import("@udf-js/pdf"), loadPdfFonts()]);
      const bytes = await writePdf(model, {
        fonts,
        title: fileName.replace(/\.udf$/i, ""),
        author: "UDF-JS",
        ...(pdfPlanRef.current ? { pages: pdfPlanRef.current } : {})
      });
      downloadFile(bytes, fileName.replace(/\.udf$/i, "") + ".pdf", "application/pdf");
      setMessage(
        "Belge PDF olarak dışa aktarıldı" +
        (issues.length ? ` (${issues.length} dönüşüm uyarısı; ayrıntılar durum çubuğunda).` : ".")
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "PDF oluşturulamadı.");
    } finally {
      setExporting(false);
    }
  }

  async function exportWord() {
    setExportingWord(true);
    setMessage(null);
    setError(null);
    try {
      const { writeDocx } = await import("@udf-js/docx");
      const bytes = await writeDocx(model, {
        title: fileName.replace(/\.udf$/i, ""),
        creator: "UDF-JS"
      });
      downloadFile(
        bytes,
        fileName.replace(/\.udf$/i, "") + ".docx",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      );
      setMessage("Belge Word (.docx) olarak dışa aktarıldı.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Word belgesi oluşturulamadı.");
    } finally {
      setExportingWord(false);
    }
  }

  return (
    <main
      className={`editor-app${dragActive ? " is-dragging" : ""}`}
      onDragOver={(event) => { event.preventDefault(); setDragActive(true); }}
      onDragLeave={() => setDragActive(false)}
      onDrop={handleDrop}
    >
      <header className="editor-topbar">
        <div className="editor-brand">
          <span className="brand-mark">U</span>
          <span>UDF-JS</span>
          <span className="brand-version">v{__APP_VERSION__}</span>
        </div>
        <input
          className="file-name"
          value={fileName}
          onChange={(event) => {
            const value = event.currentTarget.value;
            fileNameRef.current = value;
            setFileName(value);
            scheduleAutosave();
          }}
          aria-label="Dosya adı"
          spellCheck={false}
        />
        <div className="topbar-actions">
          {installAvailable && (
            <button type="button" className="button" onClick={promptInstall}>Uygulamayı yükle</button>
          )}
          <button type="button" className="button" onClick={openSample} disabled={loading}>Örnek</button>
          <button type="button" className="button" onClick={openTemplateGallery} disabled={loading}>Şablonlar</button>
          <label className="button">
            Aç
            <input type="file" accept=".udf,application/zip,application/octet-stream" hidden onChange={handleFileChange} />
          </label>
          <button type="button" className="button" onClick={newDocument} disabled={loading}>Yeni</button>
          <button type="button" className="button" onClick={exportPdf} disabled={saving || exporting || exportingWord || loading}>
            {exporting ? "PDF hazırlanıyor…" : "PDF"}
          </button>
          <button type="button" className="button" onClick={exportWord} disabled={saving || exporting || exportingWord || loading}>
            {exportingWord ? "Word hazırlanıyor…" : "Word"}
          </button>
          <button type="button" className="button button-primary" onClick={save} disabled={saving || exporting || exportingWord || loading}>
            {saving ? "Kaydediliyor…" : "Kaydet"}
          </button>
        </div>
      </header>

      {draftAvailable && (
        <div className="draft-banner" role="status">
          <span>
            Kaydedilmemiş bir taslak bulundu ({new Date(draftAvailable.savedAt).toLocaleString("tr-TR")}).
            Geri yüklemek ister misiniz?
          </span>
          <button type="button" className="primary" onClick={restoreDraft}>Geri yükle</button>
          <button type="button" onClick={dismissDraft}>Yoksay</button>
        </div>
      )}

      {updateReady && (
        <div className="update-banner" role="status">
          <span>Yeni bir sürüm hazır. Yenilemek için tıklayın; çalışmanız taslak olarak korunur.</span>
          <button type="button" className="primary" onClick={() => { persistDraft(); window.location.reload(); }}>Yenile</button>
          <button type="button" onClick={() => setUpdateReady(false)}>Sonra</button>
        </div>
      )}

      {dragActive && <div className="drop-overlay">UDF dosyasını buraya bırakın</div>}

      <TemplateGallery
        open={templateOpen}
        onClose={() => setTemplateOpen(false)}
        onSelect={selectTemplate}
      />

      <ErrorBoundary>
      <EditorView
        model={model}
        issues={issues}
        fileName={fileName}
        pdfPlanRef={pdfPlanRef}
        onSave={save}
        saving={saving}
        saveMessage={message}
        saveError={error}
        showSave={false}
        onChange={handleModelChange}
        draftStatus={draftStatus}
      />
      </ErrorBoundary>
    </main>
  );
}
