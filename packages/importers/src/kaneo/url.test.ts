import { describe, expect, it } from "vite-plus/test";
import { normalizeKaneoUrl } from "./url.js";

describe("normalizeKaneoUrl", () => {
  it("adds HTTPS and strips /api while keeping the instance subpath", () => {
    expect(normalizeKaneoUrl("example.com/kaneo/api")).toBe(
      "https://example.com/kaneo",
    );
  });

  it("drops web app routes pasted from the address bar", () => {
    expect(
      normalizeKaneoUrl(
        "https://cloud.kaneo.app/dashboard/workspace/ws1/project/p1/board",
      ),
    ).toBe("https://cloud.kaneo.app");
    expect(normalizeKaneoUrl("http://localhost:5173/auth/sign-in")).toBe(
      "http://localhost:5173",
    );
  });
});
