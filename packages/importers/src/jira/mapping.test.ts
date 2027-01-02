import { describe, expect, it } from "vite-plus/test";
import { createJiraHtmlToMarkdown } from "./html.js";
import {
  issueDescription,
  issueNumber,
  mapIssue,
  mapPriority,
} from "./mapping.js";

const toMarkdown = createJiraHtmlToMarkdown("https://acme.atlassian.net");

describe("mapPriority", () => {
  it.each([
    ["Blocker", "urgent"],
    ["Major", "high"],
    [" Trivial ", "low"],
    ["constructor", "no-priority"],
  ])("maps %j to %s", (name, expected) => {
    expect(mapPriority(name)).toBe(expected);
  });
});

describe("issueNumber", () => {
  it.each([
    [null, undefined],
    ["A1-0", undefined],
    ["ABC", undefined],
    ["ABC-99999999999999999999", undefined],
  ])("reads the number of %j", (key, expected) => {
    expect(issueNumber(key)).toBe(expected);
  });
});

describe("issueDescription", () => {
  it("keeps raw wiki text but skips unrendered documents", () => {
    expect(
      issueDescription(
        { id: "1", key: "ABC-1", fields: { description: " h1. Raw " } },
        toMarkdown,
      ),
    ).toBe("h1. Raw");
    expect(
      issueDescription(
        { id: "1", key: "ABC-1", fields: { description: { type: "doc" } } },
        toMarkdown,
      ),
    ).toBe("");
  });
});

describe("mapIssue", () => {
  it("falls back to the issue key as title and leaves out empty fields", () => {
    expect(
      mapIssue(
        { id: "1", key: "MY_PROJ-7", fields: { summary: " " } },
        { columnKey: null, comments: [], toMarkdown },
      ),
    ).toEqual({
      key: "1",
      number: 7,
      columnKey: null,
      title: "MY_PROJ-7",
      description: "",
      priority: "no-priority",
      assignees: [],
      labelKeys: [],
      comments: [],
    });
  });
});
