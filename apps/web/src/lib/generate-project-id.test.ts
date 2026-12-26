import { describe, expect, it } from "vite-plus/test";
import generateProjectSlug from "./generate-project-id";

describe("generateProjectSlug", () => {
  it("uses the first three normalized initials after a separator", () => {
    expect(generateProjectSlug("- Ａlpha 2 Проект Delta")).toBe("A2П");
  });

  it("counts whole Unicode code points in short keys and initials", () => {
    expect(generateProjectSlug("𠀀𠀁𠀂𠀃")).toBe("𠀀𠀁𠀂");
    expect(generateProjectSlug("𐌰lpha 𐌱eta")).toBe("𐌰𐌱");
  });

  it("skips leading marks so the key can be used in a task ID", () => {
    expect(generateProjectSlug("́alpha")).toBe("ALP");
    expect(generateProjectSlug("́alpha ́beta")).toBe("AB");
  });

  it("returns an empty key when the name has no letters or numbers", () => {
    expect(generateProjectSlug("!!!")).toBe("");
  });
});
