import { describe, expect, it } from "vite-plus/test";
import { formatValidationIssues } from "./validation-issues";

describe("formatValidationIssues", () => {
  it("keeps the first issue as the message and lists every issue", () => {
    expect(
      formatValidationIssues(
        [
          { path: ["title"], message: "Required" },
          { path: ["labels", 0, "name"], message: "Too long" },
        ],
        "json",
      ),
    ).toEqual({
      message: "title: Required",
      issues: [
        { path: "body.title", message: "Required" },
        { path: "body.labels.0.name", message: "Too long" },
      ],
    });
  });

  it("names root issues after the request part", () => {
    expect(
      formatValidationIssues(
        [{ path: [], message: "Expected object" }],
        "param",
      ),
    ).toEqual({
      message: "request: Expected object",
      issues: [{ path: "params", message: "Expected object" }],
    });
  });
});
