import { expect, it } from "vite-plus/test";
import { writeImportComments } from "./write-import-comments";

it("stores a trimmed author name or bounded email before falling back to unknown", async () => {
  const rows: { externalUserName: string }[] = [];
  const tx = {
    insert: () => ({
      values: async (batch: typeof rows) => rows.push(...batch),
    }),
  } as unknown as Parameters<typeof writeImportComments>[0];

  await writeImportComments(tx, {
    tasks: [
      {
        id: "task-1",
        comments: [
          { author: { name: " Ana ", email: "ana@example.com" }, body: "One" },
          { author: { name: "  ", email: " bo@example.com " }, body: "Two" },
          { author: { email: "   " }, body: "Three" },
          { author: { email: `${"a".repeat(200)}@example.com` }, body: "Long" },
        ],
      },
    ],
    importedBy: "user-1",
    source: "planka",
    now: new Date("2026-10-11T12:00:00.000Z"),
  });

  expect(rows.map((row) => row.externalUserName)).toEqual([
    "Ana",
    "bo@example.com",
    "Unknown user",
    "a".repeat(120),
  ]);
});
