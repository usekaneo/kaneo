import { describe, expect, it } from "vite-plus/test";
import { checkCompatibility } from "./check-compatibility.js";

const plugin = (engines: string) => ({
  packageName: "kaneo-plugin-progress",
  version: "1.2.0",
  engines,
});

describe("checkCompatibility", () => {
  it("fails on an invalid range", () => {
    expect(checkCompatibility(plugin("banana"), "2.29.3")).toMatchObject({
      status: "fail",
    });
  });

  it("warns when the host version is missing or invalid", () => {
    expect(checkCompatibility(plugin(">=2 <3"), null)).toMatchObject({
      status: "warn",
    });
    expect(checkCompatibility(plugin(">=2 <3"), "dev")).toMatchObject({
      status: "warn",
    });
  });
});
