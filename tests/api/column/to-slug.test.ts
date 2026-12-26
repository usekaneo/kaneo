import { describe, expect, it } from "vite-plus/test";
import { toSlug } from "../../../apps/api/src/column/to-slug";

describe("toSlug", () => {
  it("normalizes a punctuated Unicode name with a full-width number", () => {
    expect(toSlug("  Спринт ２!  ")).toBe("спринт-2");
  });

  it("keeps combining marks attached to their base letters", () => {
    expect(toSlug("İzmir")).toBe("i̇zmir");
  });

  it("returns an empty slug for names made only of combining marks", () => {
    expect(toSlug("́́")).toBe("");
  });
});
