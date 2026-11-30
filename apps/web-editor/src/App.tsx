import { useMemo, useState } from "react";
import { addParagraph, createDocument } from "@udf-js/core";
import { renderToHtml } from "@udf-js/renderer";

export default function App() {
  const [text, setText] = useState(
    "UDF-JS Web Editor\n\nBu editör ilk geliştirme aşamasındadır. Şimdilik metin taslağı ve belge modeli önizlemesi sunar."
  );

  const preview = useMemo(() => {
    const document = createDocument();
    for (const line of text.split(/\r?\n/u)) addParagraph(document, line);
    return renderToHtml(document);
  }, [text]);

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="../" aria-label="UDF-JS home">
          <span className="brand-mark">U</span>
          <span>UDF-JS</span>
        </a>
        <span className="topbar-caption">Web Editor · Preview</span>
        <a className="home-link" href="../">Proje sayfası</a>
      </header>

      <section className="intro">
        <div>
          <p className="eyebrow">DOCUMENT TOOLKIT</p>
          <h1>UDF Web Editor</h1>
          <p className="lead">UDF-JS ortak belge modeli üzerine kurulan tarayıcı tabanlı editörün ilk prototipi.</p>
        </div>
        <span className="status">Deneysel prototip</span>
      </section>

      <section className="notice" role="status">
        <strong>Geliştirme notu:</strong> Bu sürüm henüz UDF dosyası açmaz veya UDF çıktısı üretmez.
        Reader ve Writer, gerçek UYAP örnekleriyle doğrulama tamamlandıkça etkinleştirilecektir.
      </section>

      <section className="workspace">
        <div className="panel editor-panel">
          <div className="panel-heading">
            <div><h2>Metin taslağı</h2><p>Her satır belge modelinde ayrı bir paragraf olur.</p></div>
            <span className="panel-tag">EDITOR</span>
          </div>
          <textarea
            aria-label="Document text"
            value={text}
            onChange={(event) => setText(event.target.value)}
            spellCheck
          />
          <div className="panel-footer">
            <span>{text.length} karakter</span>
            <button type="button" onClick={() => setText("")}>Temizle</button>
          </div>
        </div>

        <div className="panel preview-panel">
          <div className="panel-heading">
            <div><h2>Sayfa önizlemesi</h2><p>Normalize edilmiş belge modelinin HTML görünümü.</p></div>
            <span className="panel-tag">PREVIEW</span>
          </div>
          <div className="paper-wrap">
            <div className="paper" dangerouslySetInnerHTML={{ __html: preview }} />
          </div>
        </div>
      </section>

      <footer className="footer">
        <span>UDF-JS · Open source project</span>
        <a href="https://github.com/azmisahin-gov/udf-js">GitHub repository</a>
      </footer>
    </main>
  );
}
