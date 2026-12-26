import { describe, expect, it } from "vite-plus/test";
import { boardProjectOptions } from "./board-project-options";

const projects = [
  { id: "p1", name: "API", workspaceId: "w2" },
  { id: "p2", name: "Web", workspaceId: "w1" },
  { id: "p3", name: "App", workspaceId: "w2" },
];

describe("boardProjectOptions", () => {
  it("keeps plain project names for one workspace", () => {
    expect(
      boardProjectOptions(
        projects.filter((project) => project.workspaceId === "w2"),
        [{ id: "w2", name: "Client" }],
      ),
    ).toEqual([
      { id: "p1", name: "API" },
      { id: "p3", name: "App" },
    ]);
  });

  it("prefixes and groups projects by workspace across workspaces", () => {
    expect(
      boardProjectOptions(projects, [
        { id: "w1", name: "Agency" },
        { id: "w2", name: "Client" },
      ]),
    ).toEqual([
      { id: "p2", name: "Agency / Web" },
      { id: "p1", name: "Client / API" },
      { id: "p3", name: "Client / App" },
    ]);
  });
});
