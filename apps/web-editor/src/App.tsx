import { useState, type ChangeEvent, type DragEvent } from "react";
import { addParagraph, createDocument, type UdfDocument } from "@udf-js/core";
import { writeUdf } from "@udf-js/writer";
import { convertUdfToDocument, readUdf } from "@udf-js/reader";
import EditorView from "./EditorView.js";
import { buildOfficialTemplate, buildSampleDocument } from "./sample.js";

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

  function resetMessages() {
    setMessage(null);
    setError(null);
    setIssues([]);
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
    resetMessages();
    setModel(buildSampleDocument());
    setFileName("ornek-belge.udf");
  }

  function openTemplate() {
    resetMessages();
    setModel(buildOfficialTemplate());
    setFileName("resmi-yazi.udf");
  }

  function newDocument() {
    resetMessages();
    setModel(blankDocument());
    setFileName("yeni-belge.udf");
  }

  async function save() {
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const bytes = await writeUdf(model, { preserveUnknownXml: false });
      download(bytes, fileName);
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
        </div>
        <input
          className="file-name"
          value={fileName}
          onChange={(event) => setFileName(event.currentTarget.value)}
          aria-label="Dosya adı"
          spellCheck={false}
        />
        <div className="topbar-actions">
          <button type="button" className="button" onClick={openSample} disabled={loading}>Örnek</button>
          <button type="button" className="button" onClick={openTemplate} disabled={loading}>Şablon</button>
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

      {dragActive && <div className="drop-overlay">UDF dosyasını buraya bırakın</div>}

      <EditorView
        model={model}
        issues={issues}
        fileName={fileName}
        onSave={save}
        saving={saving}
        saveMessage={message}
        saveError={error}
        showSave={false}
      />
    </main>
  );
}
