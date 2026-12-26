import { expect, it } from "vite-plus/test";
import { toPluginProject } from "./to-plugin-project";

it("exposes translated columns in board order without leaking board data", () => {
  const board = {
    id: "p1",
    workspaceId: "w1",
    name: "Launch",
    slug: "LAU",
    isPublic: false,
    columns: [
      {
        id: "c1",
        name: "QA",
        slug: "qa",
        isFinal: null,
        tasks: [{ id: "private" }],
      },
      { id: "c2", name: "Done", slug: "done", isFinal: true, tasks: [] },
    ],
  };

  const project = toPluginProject(board, (slug, name) =>
    slug === "done" ? "Erledigt" : name,
  );
  expect(project).toEqual({
    id: "p1",
    workspaceId: "w1",
    name: "Launch",
    slug: "LAU",
    columns: [
      { id: "c1", name: "QA", slug: "qa", isFinal: false },
      { id: "c2", name: "Erledigt", slug: "done", isFinal: true },
    ],
  });
});
