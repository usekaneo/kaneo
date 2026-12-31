import { describe, expect, it } from "vite-plus/test";
import { baseImportName } from "./import-name.js";

describe("baseImportName", () => {
  it("drops the scope and the kaneo-plugin- prefix and camel cases the rest", () => {
    expect(baseImportName("@acme/kaneo-plugin-time.report")).toBe("timeReport");
  });

  it("always returns a valid identifier", () => {
    expect(baseImportName("kaneo-plugin-3d-view")).toBe("plugin3dView");
    expect(baseImportName("kaneo-plugin-delete")).toBe("deletePlugin");
    expect(baseImportName("@acme/kaneo-plugin-")).toBe("plugin");
  });
});
