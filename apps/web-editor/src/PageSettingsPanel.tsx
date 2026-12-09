import type { PageMargins, PageSettings } from "@udf-js/core";

const MM_TO_PT = 72 / 25.4;

function toMm(points: number): number {
  return Math.round((points / MM_TO_PT) * 10) / 10;
}

function fromMm(millimetres: number): number {
  return Math.min(100, Math.max(0, millimetres)) * MM_TO_PT;
}

export type PageSettingsPatch = Omit<Partial<PageSettings>, "margins"> & { margins?: Partial<PageMargins> };

interface PageSettingsPanelProps {
  page: PageSettings;
  onChange: (patch: PageSettingsPatch) => void;
}

export default function PageSettingsPanel({ page, onChange }: PageSettingsPanelProps) {
  const marginField = (label: string, key: keyof PageMargins) => (
    <label>
      {label}
      <input
        type="number"
        min={0}
        max={100}
        step={0.5}
        value={toMm(page.margins[key])}
        onChange={(event) => onChange({ margins: { [key]: fromMm(Number(event.currentTarget.value) || 0) } as Partial<PageMargins> })}
      />
    </label>
  );

  return (
    <div className="page-settings-panel">
      <label>
        Yön
        <select
          value={page.orientation}
          onChange={(event) => onChange({ orientation: event.currentTarget.value as PageSettings["orientation"] })}
        >
          <option value="portrait">Dikey</option>
          <option value="landscape">Yatay</option>
        </select>
      </label>
      <label>
        Kâğıt
        <input value="A4" readOnly aria-label="Kâğıt boyutu" />
      </label>
      {marginField("Üst (mm)", "top")}
      {marginField("Sağ (mm)", "right")}
      {marginField("Alt (mm)", "bottom")}
      {marginField("Sol (mm)", "left")}
      <label>
        Üst bilgi konumu (pt)
        <input
          type="number"
          min={0}
          max={360}
          step={1}
          value={Math.round(page.headerOffset ?? 20)}
          onChange={(event) => onChange({ headerOffset: Math.min(360, Math.max(0, Number(event.currentTarget.value) || 0)) })}
        />
      </label>
      <label>
        Alt bilgi konumu (pt)
        <input
          type="number"
          min={0}
          max={360}
          step={1}
          value={Math.round(page.footerOffset ?? 35.4)}
          onChange={(event) => onChange({ footerOffset: Math.min(360, Math.max(0, Number(event.currentTarget.value) || 0)) })}
        />
      </label>
      <div className="page-settings-actions">
        <button
          type="button"
          onClick={() => {
            const value = fromMm(15);
            onChange({ margins: { top: value, right: value, bottom: value, left: value } });
          }}
        >
          15 mm kenar boşluğu
        </button>
      </div>
    </div>
  );
}
