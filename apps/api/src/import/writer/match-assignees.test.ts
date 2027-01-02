import { describe, expect, it } from "vite-plus/test";
import {
  createAssigneeMatcher,
  unmatchedAssigneeWarning,
} from "./match-assignees";

const members = [
  { id: "u-ana", name: "Ana Lima", email: "Ana@Example.com" },
  { id: "u-bo", name: "Bo", email: "bo@example.com" },
  { id: "u-sam-1", name: "Sam", email: "sam.one@example.com" },
  { id: "u-sam-2", name: "sam", email: "sam.two@example.com" },
];

describe("createAssigneeMatcher", () => {
  it("prefers a normalized email over a conflicting name", () => {
    const matcher = createAssigneeMatcher(members);
    expect(matcher.match([{ email: " ana@example.COM ", name: "Bo" }])).toEqual(
      ["u-ana"],
    );
    expect(matcher.warning()).toBeNull();
    expect(
      matcher.match([{ email: "ana@elsewhere.com", name: "Ana Lima" }]),
    ).toEqual([]);
  });

  it("falls back to a unique, exact name when the source hides emails", () => {
    const matcher = createAssigneeMatcher(members);
    expect(matcher.match([{ name: "  ana lima " }])).toEqual(["u-ana"]);
    expect(matcher.match([{ name: "Ana" }])).toEqual([]);
    expect(matcher.match([{ name: "Sam" }])).toEqual([]);
  });

  it("ignores tasks without an assignee", () => {
    const matcher = createAssigneeMatcher(members);
    expect(matcher.match([])).toEqual([]);
    expect(matcher.match([{ name: " " }])).toEqual([]);
    expect(matcher.warning()).toBeNull();
  });

  it("keeps everyone it can match and counts a task once", () => {
    const matcher = createAssigneeMatcher(members);
    expect(
      matcher.match([
        { name: "Cy" },
        { name: "Bo" },
        { name: "Dee" },
        { name: "Ana Lima" },
        { email: "bo@example.com" },
      ]),
    ).toEqual(["u-bo", "u-ana"]);
    expect(matcher.warning()).toContain("1 task was assigned");
  });

  it("summarises the people it could not match", () => {
    const matcher = createAssigneeMatcher(members);
    matcher.match([{ name: "Cy", email: "cy@example.com" }]);
    matcher.match([{ name: "Cy", email: "cy@example.com" }]);
    matcher.match([{ email: "dee@example.com" }]);

    expect(matcher.warning()).toBe(
      "3 tasks were assigned to people who are not members of this workspace (Cy, dee@example.com). Invite them, then assign the tasks.",
    );
  });
});

describe("unmatchedAssigneeWarning", () => {
  it("lists at most five names", () => {
    expect(
      unmatchedAssigneeWarning(7, ["A", "B", "C", "D", "E", "F", "G"]),
    ).toBe(
      "7 tasks were assigned to people who are not members of this workspace (A, B, C, D, E, and 2 more). Invite them, then assign the tasks.",
    );
  });
});
