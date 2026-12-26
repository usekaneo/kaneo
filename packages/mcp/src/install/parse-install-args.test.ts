import { describe, expect, it } from "vite-plus/test";
import { parseInstallArgs } from "./index.js";

describe("parseInstallArgs", () => {
  it("accepts a leading dash in a value alongside short and long flags", () => {
    expect(
      parseInstallArgs([
        "--target",
        "-my-server",
        "--name",
        "my-kaneo",
        "-y",
        "--api-url",
        "http://example.com",
      ]),
    ).toMatchObject({
      target: "-my-server",
      name: "my-kaneo",
      yes: true,
      apiUrl: "http://example.com",
      projectDir: process.cwd(),
      help: false,
    });
  });

  it("rejects unknown options", () => {
    expect(() => parseInstallArgs(["--nope"])).toThrow("Unknown option");
  });
});
