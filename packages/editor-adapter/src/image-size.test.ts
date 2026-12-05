import { describe, expect, it } from "vitest";
import { resizeImageWidth } from "./image-size.js";

describe("resizeImageWidth", () => {
  it("preserves the aspect ratio", () => {
    expect(resizeImageWidth({ width: 200, height: 100 }, 100, { maxWidth: 400 })).toEqual({
      width: 100,
      height: 50
    });
  });

  it("clamps the width to the available maximum", () => {
    expect(resizeImageWidth({ width: 200, height: 100 }, 9999, { maxWidth: 300 })).toEqual({
      width: 300,
      height: 150
    });
  });

  it("clamps the width to the minimum", () => {
    expect(resizeImageWidth({ width: 200, height: 100 }, 1, { maxWidth: 300, minWidth: 20 })).toEqual({
      width: 20,
      height: 10
    });
  });

  it("falls back to a square ratio for unknown dimensions", () => {
    expect(resizeImageWidth({ width: 0, height: 0 }, 120, { maxWidth: 300 })).toEqual({
      width: 120,
      height: 120
    });
  });

  it("never returns a zero height", () => {
    expect(resizeImageWidth({ width: 1000, height: 1 }, 16, { maxWidth: 300 })).toEqual({
      width: 16,
      height: 1
    });
  });
});
