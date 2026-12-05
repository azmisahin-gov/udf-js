import { describe, expect, it } from "vitest";
import { validateDocumentModel } from "@udf-js/validator";
import { serializeUdfXml } from "@udf-js/writer";
import { TEMPLATES, TEMPLATE_CATEGORIES, buildTemplate, getTemplate } from "./index.js";

describe("document templates", () => {
  it("has unique ids and names", () => {
    const ids = TEMPLATES.map((template) => template.id);
    expect(new Set(ids).size).toBe(ids.length);
    const names = TEMPLATES.map((template) => template.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("covers every category", () => {
    for (const category of TEMPLATE_CATEGORIES) {
      expect(TEMPLATES.some((template) => template.category === category.id), category.id).toBe(true);
    }
  });

  it("builds a valid, serializable document for every template", () => {
    for (const template of TEMPLATES) {
      const document = template.build();
      expect(document.blocks.length, template.id).toBeGreaterThan(0);

      const validation = validateDocumentModel(document);
      const errors = validation.issues.filter((issue) => issue.severity === "error");
      expect(errors, template.id).toEqual([]);
      expect(validation.valid, template.id).toBe(true);

      const written = serializeUdfXml(document);
      expect(written.bytes.byteLength, template.id).toBeGreaterThan(0);
      expect(written.contentXml, template.id).toContain("<template");
    }
  });

  it("returns fresh documents so edits do not leak between templates", () => {
    const first = buildTemplate("resmi-ust-yazi");
    const second = buildTemplate("resmi-ust-yazi");
    expect(first).not.toBe(second);
    expect(first.blocks[0]).not.toBe(second.blocks[0]);
  });

  it("ships a page-numbered expert report template", () => {
    const template = getTemplate("bilirkisi-raporu");
    expect(template).toBeDefined();
    const document = template!.build();
    expect(document.footerAttributes["pageNumber-spec"]).toBe("BSP32_40");
    expect(document.footer.length).toBeGreaterThan(0);
    expect(document.header.length).toBeGreaterThan(0);
  });

  it("resolves templates by id", () => {
    expect(getTemplate("resmi-ust-yazi")?.category).toBe("resmi");
    expect(buildTemplate("cv").blocks.length).toBeGreaterThan(0);
    expect(() => buildTemplate("missing")).toThrow(/Unknown template/u);
  });
});
