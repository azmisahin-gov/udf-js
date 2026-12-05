import { useEffect, useMemo, useState } from "react";
import {
  TEMPLATES,
  TEMPLATE_CATEGORIES,
  type DocumentTemplate,
  type TemplateCategory
} from "@udf-js/templates";

interface TemplateGalleryProps {
  open: boolean;
  onClose: () => void;
  onSelect: (template: DocumentTemplate) => void;
}

type CategoryFilter = "all" | TemplateCategory;

const CATEGORY_LABELS = new Map<string, string>(
  TEMPLATE_CATEGORIES.map((category) => [category.id, category.label])
);

export default function TemplateGallery({ open, onClose, onSelect }: TemplateGalleryProps) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("all");

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setCategory("all");
    }
  }, [open]);

  const templates = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("tr-TR");
    return TEMPLATES.filter((template) => {
      if (category !== "all" && template.category !== category) return false;
      if (!needle) return true;
      const haystack = [template.name, template.description, ...(template.tags ?? [])]
        .join(" ")
        .toLocaleLowerCase("tr-TR");
      return haystack.includes(needle);
    });
  }, [query, category]);

  if (!open) return null;

  return (
    <div
      className="template-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="template-dialog" role="dialog" aria-modal="true" aria-labelledby="template-gallery-title">
        <header className="template-header">
          <div>
            <h2 id="template-gallery-title">Şablonlar</h2>
            <p>{TEMPLATES.length} hazır şablon · {TEMPLATE_CATEGORIES.length} kategori · Tümü sentetik içerik</p>
          </div>
          <button type="button" className="template-close" onClick={onClose} aria-label="Şablon galerisini kapat">×</button>
        </header>

        <div className="template-controls">
          <input
            className="template-search"
            type="search"
            placeholder="Şablon adı, açıklama veya etiket ara…"
            aria-label="Şablon ara"
            value={query}
            autoFocus
            onChange={(event) => setQuery(event.currentTarget.value)}
          />
        </div>

        <div className="template-categories" role="tablist" aria-label="Şablon kategorileri">
          <button
            type="button"
            role="tab"
            aria-selected={category === "all"}
            className={category === "all" ? "is-active" : ""}
            onClick={() => setCategory("all")}
          >
            Tümü
          </button>
          {TEMPLATE_CATEGORIES.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={category === item.id}
              className={category === item.id ? "is-active" : ""}
              onClick={() => setCategory(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="template-grid">
          {templates.map((template) => (
            <button
              key={template.id}
              type="button"
              className="template-card"
              onClick={() => onSelect(template)}
            >
              <span className="template-card-category">
                {CATEGORY_LABELS.get(template.category) ?? template.category}
              </span>
              <strong>{template.name}</strong>
              <span className="template-card-description">{template.description}</span>
              {template.tags?.length ? (
                <span className="template-card-tags">
                  {template.tags.map((tag) => <span key={tag}>{tag}</span>)}
                </span>
              ) : null}
            </button>
          ))}
          {templates.length === 0 && (
            <p className="template-empty">Aramanızla eşleşen şablon bulunamadı.</p>
          )}
        </div>
      </div>
    </div>
  );
}
