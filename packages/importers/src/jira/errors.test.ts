import { describe, expect, it } from "vite-plus/test";
import { jiraErrorText } from "./errors.js";

describe("jiraErrorText", () => {
  it("ignores bodies without messages", () => {
    expect(jiraErrorText({ errorMessages: [], errors: {} })).toBeUndefined();
    expect(jiraErrorText("<html></html>")).toBeUndefined();
    expect(jiraErrorText(null)).toBeUndefined();
  });

  it("bounds a provider message even without field errors", () => {
    const text = jiraErrorText({ message: "x".repeat(400) });
    expect(text).toHaveLength(301);
  });
});
