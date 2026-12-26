import { describe, expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { renderDoctor } from "./render-doctor.js";

const ui = makeUi(plainCapabilities);

describe("renderDoctor", () => {
  it("reports missing operations and counts failed checks", () => {
    const lines = renderDoctor(ui, {
      checks: [
        {
          name: "server",
          ok: true,
          detail: "localhost:1337 responded in 4 ms",
        },
        {
          name: "compatibility",
          ok: false,
          detail: "Missing 1 of 80 operations",
          missing: ["PATCH /api/task/{id}"],
        },
      ],
    }).join("\n");
    expect(lines).toContain("PATCH /api/task/{id}");
    expect(lines).toContain("1 of 2 checks failed");
  });
});
