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
import { convertUdfToDocument, readUdf } from "@udf-js/reader";
import type { DocumentTemplate } from "@udf-js/templates";
import EditorView, { type DraftStatus } from "./EditorView.js";
import TemplateGallery from "./TemplateGallery.js";
import { isInstallAvailable, promptInstall } from "./pwa.js";
import { buildSampleDocument } from "./sample.js";

const AUTOSAVE_DELAY_MS = 900;

function blankDocument(): UdfDocument {
  const document = createDocument();
  addParagraph(document, "", { marks: { fontFamily: "Times New Roman", fontSize: 11 } });
  return document;
}

function download(bytes: Uint8Array, fileName: string) {
  const blob = new Blob(
    [bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer],
    { type: "application/octet-stream" }
  );
  const url = URL.createObjectURL(blob);
  const link = window.document.createElement("a");
  link.href = url;
  link.download = fileName.toLowerCase().endsWith(".udf") ? fileName : fileName + ".udf";
  window.document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export default function App() {
  const [model, setModel] = useState<UdfDocument>(() => blankDocument());
  const [fileName, setFileName] = useState("yeni-belge.udf");
  const [issues, setIssues] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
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
        download(originalBytesRef.current, fileName);
        clearDraft();
        setMessage("Belge değiştirilmedi; özgün UDF baytları korunarak kaydedildi.");
        return;
      }

      const bytes = await writeUdf(model, {
        preserveUnknownXml: false,
        ...(sourceEntries ? { extraEntries: sourceEntries } : {})
      });
      download(bytes, fileName);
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
          <button type="button" className="button button-primary" onClick={save} disabled={saving || loading}>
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

      <EditorView
        model={model}
        issues={issues}
        fileName={fileName}
        onSave={save}
        saving={saving}
        saveMessage={message}
        saveError={error}
        showSave={false}
        onChange={handleModelChange}
        draftStatus={draftStatus}
      />
    </main>
  );
}
