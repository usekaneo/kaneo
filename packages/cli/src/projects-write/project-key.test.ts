import { Result } from "effect";
import { describe, expect, it } from "vite-plus/test";
import {
  deriveProjectKey,
  suggestProjectKey,
  validateProjectKey,
} from "./project-key.js";

describe("deriveProjectKey", () => {
  it("normalizes the first three initials and skips punctuation", () => {
    expect(deriveProjectKey(" - [Ａlpha] Beta 2 Delta")).toBe("AB2");
  });

  it("takes three code points from a single word", () => {
    expect(deriveProjectKey("𠀀𠀁𠀂𠀃")).toBe("𠀀𠀁𠀂");
  });

  it("returns an empty key when the name has no letters or numbers", () => {
    expect(deriveProjectKey("!!!")).toBe("");
  });
});

describe("validateProjectKey", () => {
  it("rejects empty, punctuated and overlong keys", () => {
    expect(Result.isFailure(validateProjectKey("  "))).toBe(true);
    expect(Result.isFailure(validateProjectKey("a-b"))).toBe(true);
    expect(Result.isFailure(validateProjectKey("ABCDEFGHI"))).toBe(true);
  });

  it("accepts eight letters and digits", () => {
    expect(Result.getOrThrow(validateProjectKey("abcd1234"))).toBe("ABCD1234");
  });
});

describe("suggestProjectKey", () => {
  it("first tries a longer prefix of the name", () => {
    expect(suggestProjectKey("Kaneo Mobile", "KM", ["KM", "kan"])).toBe("KANE");
  });

  it("falls back to a numbered key", () => {
    expect(suggestProjectKey("Kaneo", "KAN", ["kan", "kane", "kan2"])).toBe(
      "KAN3",
    );
  });

  it("stays within eight characters", () => {
    expect(
      suggestProjectKey("Abcdefgh", "ABCDEFGH", ["ABCDEFGH", "ABCD"]),
    ).toBe("ABCDEFG2");
  });
});
