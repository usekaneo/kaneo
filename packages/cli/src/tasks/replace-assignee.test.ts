import { Effect } from "effect";
import { expect, it } from "vite-plus/test";
import { KaneoApi } from "../api/kaneo-api.js";
import { replaceAssignee } from "./replace-assignee.js";

const task = {
  id: "t1",
  assigneeId: "ada",
  assigneeName: "Ada",
  assignees: [
    { id: "ada", name: "Ada" },
    { id: "ben", name: "Ben" },
  ],
};

async function requestsFor(userId: string | null) {
  const requests: string[] = [];
  const api = {
    request: (method: string, path: string) => {
      requests.push(`${method} ${path}`);
      return Effect.succeed({});
    },
  } as unknown as typeof KaneoApi.Service;
  await Effect.runPromise(
    replaceAssignee(task, userId).pipe(Effect.provideService(KaneoApi, api)),
  );
  return requests;
}

it("removes the others when the first assignee is picked again", async () => {
  expect(await requestsFor("ada")).toEqual([
    "PUT /api/task/assignee/t1",
    "DELETE /api/task/t1/assignees/ben",
  ]);
});

it("leaves replacing and clearing to the server otherwise", async () => {
  for (const userId of ["cleo", null]) {
    expect(await requestsFor(userId)).toEqual(["PUT /api/task/assignee/t1"]);
  }
});
