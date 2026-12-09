import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { addParagraph, createDocument, type UdfDocument } from "@udf-js/core";
import {
  DRAFT_STORAGE_KEY,
  DraftTooLargeError,
  HANDOFF_MESSAGES,
  createEditorMessage,
  parseDraft,
  parseHandoffPayload,
  readHandoffFromLocation,
  sanitizeFileName,
  serializeDraft,
  type EditorDraft,
  type HandoffMessageName,
  type HandoffOptions,
  type ParsedHandoff
} from "@udf-js/editor-adapter";
import { validateDocumentModel } from "@udf-js/validator";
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
const MAX_UDF_BYTES = 200 * 1024 * 1024;
const HANDOFF_QUERY_KEYS = ["import", "importFile", "file", "model", "handoff"];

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
  link.download = sanitizeFileName(fileName);
  window.document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function downloadUdf(bytes: Uint8Array, fileName: string) {
  const safeName = sanitizeFileName(fileName);
  downloadFile(bytes, safeName.toLowerCase().endsWith(".udf") ? safeName : safeName + ".udf", "application/octet-stream");
}

function cleanHandoffUrl() {
  const url = new URL(window.location.href);
  for (const key of HANDOFF_QUERY_KEYS) url.searchParams.delete(key);
  if (/^#(?:udf|udffile|file|model)=/u.test(url.hash)) url.hash = "";
  window.history.replaceState(null, "", url.pathname + url.search + url.hash);
}

function confirmDiscard(action: string): boolean {
  if (!window.confirm(`Kaydedilmemiş değişiklikler var. ${action} işlemi devam etsin mi?`)) return false;
  return true;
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
  const [draftAvailable, setDraftAvailable] = useState<EditorDraft | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const [draftStatus, setDraftStatus] = useState<DraftStatus>("off");
  const [updateReady, setUpdateReady] = useState(false);
  const [installAvailable, setInstallAvailable] = useState(() => isInstallAvailable());
  const [dirty, setDirty] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [embedded, setEmbedded] = useState(false);
  const [hostConnected, setHostConnected] = useState(false);

  const modelRef = useRef(model);
  const pdfPlanRef = useRef<PdfPagePlan[] | null>(null);
  const fileNameRef = useRef(fileName);
  const draftReadyRef = useRef(draftReady);
  const autosaveTimer = useRef<number | null>(null);
  const changedTimer = useRef<number | null>(null);
  const originalBytesRef = useRef<Uint8Array | null>(null);
  const sourceEntriesRef = useRef<Readonly<Record<string, Uint8Array>> | null>(null);
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const handoffHandledRef = useRef(false);
  const handoffOptionsRef = useRef<HandoffOptions>({});
  const saveRef = useRef<() => Promise<Uint8Array | undefined>>(async () => undefined);
  const sendRef = useRef<() => Promise<void>>(async () => {});
  const exportPdfRef = useRef<() => Promise<void>>(async () => {});
  const exportWordRef = useRef<() => Promise<void>>(async () => {});
  const loadBytesRef = useRef<(bytes: Uint8Array, name: string, options?: { skipConfirm?: boolean; source?: string }) => Promise<boolean>>(async () => false);
  const applyHandoffModelRef = useRef<(handoff: ParsedHandoff) => void>(() => {});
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

  const hostTargets = useCallback((): Window[] => {
    try {
      // An embedded editor reports to its parent; a popup reports to its opener.
      if (window.parent && window.parent !== window) return [window.parent];
    } catch {
      /* ignore */
    }
    try {
      if (window.opener && window.opener !== window) return [window.opener];
    } catch {
      /* cross-origin opener is still a valid postMessage target */
    }
    return [];
  }, []);

  const postToHost = useCallback((
    type: HandoffMessageName,
    payload: Record<string, unknown> = {},
    bytes?: Uint8Array,
    bytesKey = "udf"
  ): boolean => {
    const targets = hostTargets();
    if (targets.length === 0) return false;
    const configured = handoffOptionsRef.current.parentOrigin;
    const origin = configured && configured !== "null" ? configured : "*";
    const context: Record<string, unknown> = {};
    if (handoffOptionsRef.current.returnUrl) context.returnUrl = handoffOptionsRef.current.returnUrl;
    if (handoffOptionsRef.current.source) context.source = handoffOptionsRef.current.source;
    const messagePayload = { ...context, ...payload };
    let sent = false;

    for (const target of targets) {
      try {
        if (bytes) {
          const copy = bytes.slice();
          const body = { ...messagePayload, [bytesKey]: copy.buffer };
          target.postMessage(createEditorMessage(type, body), origin, [copy.buffer]);
        } else {
          target.postMessage(createEditorMessage(type, messagePayload), origin);
        }
        sent = true;
      } catch {
        try {
          target.postMessage(createEditorMessage(type, messagePayload), "*");
          sent = true;
        } catch {
          /* the host may have been closed */
        }
      }
    }
    return sent;
  }, [hostTargets]);

  const handleModelChange = useCallback(() => {
    dirtyRef.current = true;
    setDirty(true);
    scheduleAutosave();
    if (changedTimer.current !== null) window.clearTimeout(changedTimer.current);
    changedTimer.current = window.setTimeout(() => {
      changedTimer.current = null;
      postToHost(HANDOFF_MESSAGES.changed, { fileName: fileNameRef.current });
    }, 250);
  }, [postToHost, scheduleAutosave]);

  const clearDraft = useCallback(() => {
    if (autosaveTimer.current !== null) {
      window.clearTimeout(autosaveTimer.current);
      autosaveTimer.current = null;
    }
    window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    setDraftStatus("off");
  }, []);

  function resetMessages() {
    setMessage(null);
    setError(null);
    setIssues([]);
  }

  function applyHandoffModel(handoff: ParsedHandoff) {
    if (!handoff.model) return;
    const safeName = sanitizeFileName(handoff.fileName);
    resetMessages();
    setModel(handoff.model);
    setFileName(safeName);
    sourceEntriesRef.current = null;
    originalBytesRef.current = null;
    dirtyRef.current = true;
    setDirty(true);
    setLastSavedAt(null);
    setDraftAvailable(null);
    setDraftReady(true);
    clearDraft();
    setMessage("Başka bir uygulamadan aktarılan belge açıldı: " + safeName);
    postToHost(HANDOFF_MESSAGES.loaded, {
      fileName: safeName,
      model: handoff.model,
      source: handoff.options.source ?? "handoff"
    });
  }
  applyHandoffModelRef.current = applyHandoffModel;

  async function loadBytes(
    bytes: Uint8Array,
    name: string,
    options: { skipConfirm?: boolean; source?: string } = {}
  ): Promise<boolean> {
    if (!options.skipConfirm && dirtyRef.current && !confirmDiscard("Yeni dosya açma")) return false;
    if (bytes.byteLength > MAX_UDF_BYTES) {
      setError("Dosya 200 MB sınırını aşıyor; tarayıcıda güvenle açılamaz.");
      return false;
    }
    setLoading(true);
    resetMessages();
    try {
      const source = readUdf(bytes);
      const conversion = convertUdfToDocument(source, { allowLossy: true });
      const document = conversion.document;
      if (!document) {
        setError(
          "Bu UDF düzenlenebilir modele dönüştürülemedi. Dosya açılmadı; lütfen farklı bir dosya deneyin."
        );
        return false;
      }
      const safeName = sanitizeFileName(name.toLowerCase().endsWith(".udf") ? name : name + ".udf");
      setModel(document);
      setIssues(conversion.issues.map((issue) => `${issue.code}: ${issue.message}`));
      setFileName(safeName);
      // Keep archive entries such as documentproperties.xml so saving does not drop them.
      sourceEntriesRef.current = source.entries;
      originalBytesRef.current = source.originalBytes;
      dirtyRef.current = false;
      setDirty(false);
      setLastSavedAt(null);
      setDraftAvailable(null);
      setDraftReady(true);
      clearDraft();
      setMessage(
        options.source === "handoff"
          ? "Başka bir uygulamadan aktarılan UDF açıldı: " + safeName
          : "UDF belgesi açıldı: " + safeName
      );
      postToHost(HANDOFF_MESSAGES.loaded, {
        fileName: safeName,
        model: document,
        issues: conversion.issues.map((issue) => issue.code),
        source: options.source ?? "file"
      });
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Dosya okunamadı.");
      return false;
    } finally {
      setLoading(false);
    }
  }
  loadBytesRef.current = loadBytes;

  function adoptNewDocument(document: UdfDocument, name: string, source = "new") {
    const safeName = sanitizeFileName(name);
    resetMessages();
    setModel(document);
    setFileName(safeName);
    sourceEntriesRef.current = null;
    originalBytesRef.current = null;
    dirtyRef.current = false;
    setDirty(false);
    setLastSavedAt(null);
    setDraftAvailable(null);
    setDraftReady(true);
    clearDraft();
    postToHost(HANDOFF_MESSAGES.loaded, { fileName: safeName, model: document, source });
  }

  useEffect(() => {
    if (handoffHandledRef.current) return;
    handoffHandledRef.current = true;
    const result = readHandoffFromLocation(window.location.search, window.location.hash, window.localStorage);
    handoffOptionsRef.current = result.options;
    setEmbedded(Boolean(result.options.embed));
    setHostConnected(hostTargets().length > 0);
    if (result.error) setError(result.error);
    postToHost(HANDOFF_MESSAGES.ready, {
      version: __APP_VERSION__,
      capabilities: ["open", "save", "send", "pdf", "docx", "model", "udf"]
    });

    const handoff = result.handoff;
    if (handoff) {
      const previous = window.localStorage.getItem(DRAFT_STORAGE_KEY);
      if (previous) window.localStorage.setItem(DRAFT_STORAGE_KEY + ":prev", previous);

      const finish = () => {
        if (result.storageKey) window.localStorage.removeItem(result.storageKey);
        cleanHandoffUrl();
      };

      if (handoff.kind === "model") {
        applyHandoffModelRef.current(handoff);
        finish();
        return;
      }

      void loadBytesRef.current(handoff.bytes!, handoff.fileName, {
        skipConfirm: true,
        source: "handoff"
      }).then((ok) => {
        if (ok) finish();
        else {
          setError("Aktarılan UDF açılamadı; dosya değiştirilmedi.");
          setDraftReady(true);
        }
      });
      return;
    }

    const stored = parseDraft(window.localStorage.getItem(DRAFT_STORAGE_KEY));
    if (stored) setDraftAvailable(stored);
    else setDraftReady(true);
  }, [hostTargets]);

  useEffect(() => {
    setHostConnected(hostTargets().length > 0);
  }, [hostTargets]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== "object") return;
      const record = data as Record<string, unknown>;
      const type = record.type;
      if (typeof type !== "string" || !Object.values(HANDOFF_MESSAGES).includes(type as HandoffMessageName)) return;
      if (record.protocol !== undefined && record.protocol !== "udf-js") return;
      const expected = handoffOptionsRef.current.parentOrigin;
      if (expected && expected !== "*" && event.origin !== expected) return;
      const allowedSources = new Set<Window | null>([window, window.parent, window.opener]);
      if (event.source && !allowedSources.has(event.source as Window)) return;

      if (type === HANDOFF_MESSAGES.open) {
        const parsed = parseHandoffPayload(record.payload ?? record);
        if (!parsed) {
          postToHost(HANDOFF_MESSAGES.error, { message: "Aktarılan belge okunamadı." });
          return;
        }
        if (parsed.kind === "model") {
          applyHandoffModelRef.current(parsed);
        } else {
          void loadBytesRef.current(parsed.bytes!, parsed.fileName, { skipConfirm: true, source: "message" });
        }
        return;
      }
      if (type === HANDOFF_MESSAGES.requestDocument || type === HANDOFF_MESSAGES.save) {
        void sendRef.current();
        return;
      }
      if (type === HANDOFF_MESSAGES.export) {
        const payload = record.payload;
        const format = payload && typeof payload === "object" ? (payload as Record<string, unknown>).format : undefined;
        if (format === "pdf") void exportPdfRef.current();
        else if (format === "docx" || format === "word") void exportWordRef.current();
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [postToHost]);

  useEffect(() => {
    const api = {
      version: __APP_VERSION__,
      openModel: (value: UdfDocument, name?: string) => {
        const parsed = parseHandoffPayload({ model: value, fileName: name ?? "aktarilan-belge.udf" });
        if (parsed?.model) applyHandoffModelRef.current(parsed);
      },
      openUdf: (bytes: Uint8Array | ArrayBuffer, name?: string) => loadBytesRef.current(
        bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes),
        name ?? "aktarilan-belge.udf",
        { skipConfirm: true, source: "api" }
      ),
      getModel: () => modelRef.current,
      getFileName: () => fileNameRef.current,
      save: () => saveRef.current(),
      sendToHost: () => sendRef.current(),
      exportPdf: () => exportPdfRef.current(),
      exportWord: () => exportWordRef.current()
    };
    window.UdfJsEditor = api;
    return () => {
      if (window.UdfJsEditor === api) delete window.UdfJsEditor;
    };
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
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", flush);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", flush);
      window.removeEventListener("beforeunload", onBeforeUnload);
      flush();
    };
  }, [persistDraft]);

  useEffect(() => {
    document.title = `${fileName} · UDF-JS`;
  }, [fileName]);

  async function openFile(file: File) {
    if (file.size > MAX_UDF_BYTES) {
      setError("Dosya 200 MB sınırını aşıyor; tarayıcıda güvenle açılamaz.");
      return;
    }
    if (dirtyRef.current && !confirmDiscard("Yeni dosya açma")) return;
    await loadBytes(new Uint8Array(await file.arrayBuffer()), file.name, { skipConfirm: true, source: "file" });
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
    if (!confirmDiscard("Örnek belge açma")) return;
    adoptNewDocument(buildSampleDocument(), "ornek-belge.udf", "sample");
  }

  function openTemplateGallery() {
    setTemplateOpen(true);
  }

  function selectTemplate(template: DocumentTemplate) {
    if (!confirmDiscard("Şablon açma")) return;
    setTemplateOpen(false);
    adoptNewDocument(template.build(), template.id + ".udf", "template");
  }

  function newDocument() {
    if (!confirmDiscard("Yeni belge oluşturma")) return;
    adoptNewDocument(blankDocument(), "yeni-belge.udf", "new");
  }

  function restoreDraft() {
    if (!draftAvailable) return;
    if (!confirmDiscard("Taslağı geri yükleme")) return;
    resetMessages();
    setModel(draftAvailable.model);
    setFileName(draftAvailable.fileName);
    sourceEntriesRef.current = null;
    originalBytesRef.current = null;
    dirtyRef.current = true;
    setDirty(true);
    setLastSavedAt(null);
    setDraftAvailable(null);
    setDraftReady(true);
    setDraftStatus("saved");
  }

  function dismissDraft() {
    setDraftAvailable(null);
    setDraftReady(true);
    clearDraft();
  }

  function validationError(document: UdfDocument): string | null {
    const validation = validateDocumentModel(document);
    const errors = validation.issues.filter((issue) => issue.severity === "error");
    return errors.length > 0 ? errors.slice(0, 3).map((issue) => issue.message).join(" ") : null;
  }

  async function buildCurrentUdf(): Promise<Uint8Array> {
    if (!dirtyRef.current && originalBytesRef.current) return originalBytesRef.current;
    return writeUdf(modelRef.current, {
      preserveUnknownXml: false,
      ...(sourceEntriesRef.current ? { extraEntries: sourceEntriesRef.current } : {})
    });
  }

  async function save(): Promise<Uint8Array | undefined> {
    if (savingRef.current) return undefined;
    savingRef.current = true;
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const invalid = validationError(modelRef.current);
      if (invalid) {
        setError("Belge doğrulanamadı: " + invalid);
        return undefined;
      }
      const safeName = sanitizeFileName(fileNameRef.current);
      if (safeName !== fileNameRef.current) {
        fileNameRef.current = safeName;
        setFileName(safeName);
      }
      const unchanged = !dirtyRef.current && originalBytesRef.current !== null;
      const bytes = await buildCurrentUdf();
      downloadUdf(bytes, safeName);
      originalBytesRef.current = bytes;
      dirtyRef.current = false;
      setDirty(false);
      setLastSavedAt(Date.now());
      clearDraft();
      setMessage(
        unchanged
          ? "Belge değiştirilmedi; özgün UDF baytları korunarak kaydedildi."
          : "Belge UDF olarak kaydedildi. Resmî kullanımdan önce UYAP Editör’de doğrulayın."
      );
      postToHost(HANDOFF_MESSAGES.saved, { fileName: safeName, model: modelRef.current }, bytes);
      return bytes;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Belge kaydedilemedi.");
      return undefined;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }
  saveRef.current = save;

  async function sendToHost() {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const invalid = validationError(modelRef.current);
      if (invalid) {
        setError("Belge doğrulanamadı: " + invalid);
        return;
      }
      const safeName = sanitizeFileName(fileNameRef.current);
      if (safeName !== fileNameRef.current) {
        fileNameRef.current = safeName;
        setFileName(safeName);
      }
      const bytes = await buildCurrentUdf();
      const sent = postToHost(HANDOFF_MESSAGES.saved, { fileName: safeName, model: modelRef.current }, bytes);
      if (!sent) downloadUdf(bytes, safeName);
      originalBytesRef.current = bytes;
      dirtyRef.current = false;
      setDirty(false);
      setLastSavedAt(Date.now());
      clearDraft();
      setMessage(sent ? "Belge üst uygulamaya gönderildi." : "Bağlı uygulama bulunamadı; belge indirildi.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Belge gönderilemedi.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }
  sendRef.current = sendToHost;

  async function exportPdf() {
    setExporting(true);
    setMessage(null);
    setError(null);
    try {
      const [{ writePdf }, fonts] = await Promise.all([import("@udf-js/pdf"), loadPdfFonts()]);
      const baseName = sanitizeFileName(fileNameRef.current).replace(/\.udf$/iu, "");
      const bytes = await writePdf(modelRef.current, {
        fonts,
        title: baseName,
        author: "UDF-JS",
        ...(pdfPlanRef.current ? { pages: pdfPlanRef.current } : {})
      });
      downloadFile(bytes, baseName + ".pdf", "application/pdf");
      postToHost(HANDOFF_MESSAGES.exported, {
        format: "pdf",
        fileName: baseName + ".pdf",
        model: modelRef.current
      }, bytes, "data");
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
  exportPdfRef.current = exportPdf;

  async function exportWord() {
    setExportingWord(true);
    setMessage(null);
    setError(null);
    try {
      const { writeDocx } = await import("@udf-js/docx");
      const baseName = sanitizeFileName(fileNameRef.current).replace(/\.udf$/iu, "");
      const bytes = await writeDocx(modelRef.current, {
        title: baseName,
        creator: "UDF-JS"
      });
      downloadFile(
        bytes,
        baseName + ".docx",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      );
      postToHost(HANDOFF_MESSAGES.exported, {
        format: "docx",
        fileName: baseName + ".docx",
        model: modelRef.current
      }, bytes, "data");
      setMessage("Belge Word (.docx) olarak dışa aktarıldı.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Word belgesi oluşturulamadı.");
    } finally {
      setExportingWord(false);
    }
  }
  exportWordRef.current = exportWord;

  const busy = saving || exporting || exportingWord || loading;

  return (
    <main
      className={`editor-app${dragActive ? " is-dragging" : ""}${embedded ? " is-embedded" : ""}`}
      onDragOver={(event) => { event.preventDefault(); setDragActive(true); }}
      onDragLeave={() => setDragActive(false)}
      onDrop={handleDrop}
    >
      <header className="editor-topbar">
        <div className={`editor-brand${embedded ? " embed-hide" : ""}`}>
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
            dirtyRef.current = true;
            setDirty(true);
            scheduleAutosave();
          }}
          aria-label="Dosya adı"
          title="Dosya adı"
          spellCheck={false}
        />
        <span className={`save-state${dirty ? " is-dirty" : lastSavedAt ? " is-saved" : ""}`}>
          {dirty
            ? "Kaydedilmedi"
            : lastSavedAt
              ? `Kaydedildi ${new Date(lastSavedAt).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}`
              : "Hazır"}
        </span>
        <div className="topbar-actions">
          {installAvailable && (
            <button type="button" className="button embed-hide" onClick={promptInstall}>Uygulamayı yükle</button>
          )}
          <button type="button" className="button embed-hide" onClick={openSample} disabled={loading}>Örnek</button>
          <button type="button" className="button embed-hide" onClick={openTemplateGallery} disabled={loading}>Şablonlar</button>
          <label className="button embed-hide">
            Aç
            <input type="file" accept=".udf,application/zip,application/octet-stream" hidden onChange={handleFileChange} />
          </label>
          <button type="button" className="button embed-hide" onClick={newDocument} disabled={loading}>Yeni</button>
          <button type="button" className="button" onClick={exportPdf} disabled={busy}>
            {exporting ? "PDF hazırlanıyor…" : "PDF"}
          </button>
          <button type="button" className="button" onClick={exportWord} disabled={busy}>
            {exportingWord ? "Word hazırlanıyor…" : "Word"}
          </button>
          {hostConnected && (
            <button type="button" className="button" onClick={sendToHost} disabled={busy}>
              {saving ? "Gönderiliyor…" : "Gönder"}
            </button>
          )}
          <button type="button" className="button button-primary" onClick={save} disabled={busy}>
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
