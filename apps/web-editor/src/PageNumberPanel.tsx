import {
  DEFAULT_PAGE_NUMBER_FORMAT,
  createPageNumberAttributes,
  parsePageNumberFormat,
  type PageNumberFormat
} from "@udf-js/editor-adapter";
import type { PageSectionAttributes, TextAlignment } from "@udf-js/core";

interface PageNumberPanelProps {
  target: "header" | "footer";
  onTargetChange: (target: "header" | "footer") => void;
  attributes: PageSectionAttributes;
  onChange: (attributes: PageSectionAttributes) => void;
  onRemove: () => void;
}

const ALIGNMENTS: Array<{ value: TextAlignment; label: string }> = [
  { value: "left", label: "Sol" },
  { value: "center", label: "Orta" },
  { value: "right", label: "Sağ" }
];

export default function PageNumberPanel({
  target,
  onTargetChange,
  attributes,
  onChange,
  onRemove
}: PageNumberPanelProps) {
  const current = parsePageNumberFormat(attributes);
  const format = current ?? DEFAULT_PAGE_NUMBER_FORMAT;
  const update = (patch: Partial<PageNumberFormat>) => {
    onChange({ ...attributes, ...createPageNumberAttributes({ ...format, ...patch }) });
  };

  return (
    <div className="page-number-panel">
      <label>
        Bölüm
        <select value={target} onChange={(event) => onTargetChange(event.currentTarget.value as "header" | "footer")}>
          <option value="footer">Alt bilgi</option>
          <option value="header">Üst bilgi</option>
        </select>
      </label>
      <label>
        Hizalama
        <select
          value={format.alignment}
          onChange={(event) => update({ alignment: event.currentTarget.value as TextAlignment })}
        >
          {ALIGNMENTS.map((alignment) => (
            <option key={alignment.value} value={alignment.value}>{alignment.label}</option>
          ))}
        </select>
      </label>
      <label className="checkbox">
        <input
          type="checkbox"
          checked={format.showTotal}
          onChange={(event) => update({ showTotal: event.currentTarget.checked })}
        />
        Toplam sayfa
      </label>
      <label>
        Ayırıcı
        <input
          value={format.separator}
          disabled={!format.showTotal}
          onChange={(event) => update({ separator: event.currentTarget.value })}
        />
      </label>
      <label>
        Ön metin
        <input value={format.before} onChange={(event) => update({ before: event.currentTarget.value })} />
      </label>
      <label>
        Son metin
        <input value={format.after} onChange={(event) => update({ after: event.currentTarget.value })} />
      </label>
      <label>
        Başlangıç
        <input
          type="number"
          min={1}
          value={format.startNumber}
          onChange={(event) => update({ startNumber: Math.max(1, Number(event.currentTarget.value) || 1) })}
        />
      </label>
      <label>
        Punto
        <input
          type="number"
          min={6}
          max={72}
          value={format.fontSize}
          onChange={(event) => update({ fontSize: Math.min(72, Math.max(6, Number(event.currentTarget.value) || 10)) })}
        />
      </label>
      <div className="page-number-actions">
        <button type="button" onClick={onRemove} disabled={!current}>Sayfa numarasını kaldır</button>
      </div>
      <p className="page-number-hint">
        Sayfa numarası üst/alt bilgi öznitelikleri olarak yazılır; PDF ve Word çıktısında da görünür.
      </p>
    </div>
  );
}
