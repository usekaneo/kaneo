import { describe, expect, it } from "vite-plus/test";
import { flattenProjectSections, groupProjectsByGroup } from "./group-projects";

const groups = [{ id: "g1" }, { id: "g2" }, { id: "g3" }];

const projects = [
  { id: "p1", groupId: "g2" },
  { id: "p2", groupId: null },
  { id: "p3", groupId: "g1" },
  { id: "p4", groupId: "g2" },
];

describe("groupProjectsByGroup", () => {
  it("buckets projects into their group, in group order, keeping project order", () => {
    const { sections, ungrouped } = groupProjectsByGroup(projects, groups);

    expect(sections.map((section) => section.group.id)).toEqual([
      "g1",
      "g2",
      "g3",
    ]);
    expect(
      sections.map((section) => section.projects.map((p) => p.id)),
    ).toEqual([["p3"], ["p1", "p4"], []]);
    expect(ungrouped.map((project) => project.id)).toEqual(["p2"]);
  });

  it("falls back to ungrouped when a project points at a group that is gone", () => {
    const { sections, ungrouped } = groupProjectsByGroup(
      [
        { id: "p1", groupId: "deleted-group" },
        { id: "p2", groupId: "g1" },
      ],
      groups,
    );

    expect(sections[0].projects.map((project) => project.id)).toEqual(["p2"]);
    expect(ungrouped.map((project) => project.id)).toEqual(["p1"]);
  });

  it("returns everything as ungrouped when there are no groups", () => {
    const { sections, ungrouped } = groupProjectsByGroup(projects, undefined);

    expect(sections).toEqual([]);
    expect(ungrouped.map((project) => project.id)).toEqual([
      "p1",
      "p2",
      "p3",
      "p4",
    ]);
  });

  it("handles a missing project list", () => {
    const { sections, ungrouped } = groupProjectsByGroup(undefined, groups);

    expect(sections.map((section) => section.projects)).toEqual([[], [], []]);
    expect(ungrouped).toEqual([]);
  });
});

describe("flattenProjectSections", () => {
  it("lists grouped projects in group order, then the ungrouped ones", () => {
    const flattened = flattenProjectSections(
      groupProjectsByGroup(projects, groups),
    );

    expect(flattened.map((project) => project.id)).toEqual([
      "p3",
      "p1",
      "p4",
      "p2",
    ]);
  });
});
