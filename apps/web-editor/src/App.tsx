import { useMemo, useState, type ChangeEvent } from "react";
import {
  analyzeOfficialLetter,
  extractUdfPlainText,
  readUdf,
  writeOriginalUdf,
  type OfficialLetterAnalysis,
  type UdfPlainTextResult,
  type UdfReadResult
} from "@udf-js/reader";

interface LoadedDocument {
  name: string;
  result: UdfReadResult;
}

export default function App() {
  const [loaded, setLoaded] = useState<LoadedDocument | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);

  const plainText: UdfPlainTextResult | null = useMemo(
    () => loaded ? extractUdfPlainText(loaded.result) : null,
    [loaded]
  );
  const letterAnalysis: OfficialLetterAnalysis | null = useMemo(
    () => plainText ? analyzeOfficialLetter(plainText.text) : null,
    [plainText]
  );

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    setReading(true);
    setError(null);
    setLoaded(null);
    setCopyStatus(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const result = readUdf(bytes);
      setLoaded({ name: file.name, result });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Dosya okunamadı.");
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
        <span className="topbar-caption">UDF Reader · Plain Text Preview</span>
        <a className="home-link" href="../">Proje sayfası</a>
      </header>

      <section className="intro">
        <div>
          <p className="eyebrow">YEREL DOSYA İNCELEME</p>
          <h1>UDF Belge Okuyucu</h1>
          <p className="lead">
            UDF dosyasını tarayıcıda açın. Paragraflar ve tablolar okunabilir düz metin olarak
            sıralanır; kaynak XML ayrıca korunur ve incelenebilir.
          </p>
        </div>
        <span className="status">Reader · Deneysel</span>
      </section>

      <section className="notice" role="note">
        <strong>Önemli:</strong> Dosya tarayıcıda işlenir, sunucuya yüklenmez. Bu sürüm metni çıkarır
        ve özgün dosyayı aynen indirebilir; içerik düzenleyip UDF olarak yeniden yazmaz.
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
