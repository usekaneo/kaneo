import { describe, expect, it } from "vite-plus/test";
import { detectCodeLanguage } from "./detect-code-language";

describe("detectCodeLanguage", () => {
  it.each([
    ["import { x } from './x';\nexport default x;", "javascript"],
    ["let total: number = 1;", "typescript"],
    ['{"a": 1, "b": [1, 2]}', "json"],
    ["func greet(name: String) -> String {", "swift"],
    ['<div class="card">Hi</div>', "html"],
    ['<?xml version="1.0"?><note/>', "xml"],
    ["name: kaneo\nversion: 2\nservices:\n  - api", "yaml"],
  ])("detects %j as %s", (code, language) => {
    expect(detectCodeLanguage(code)).toBe(language);
  });

  it("leaves prose and empty blocks as plain text", () => {
    expect(detectCodeLanguage("hello world")).toBeNull();
    expect(detectCodeLanguage("   ")).toBeNull();
  });
});
