import { afterEach, expect, it, vi } from "vite-plus/test";
import createTaskRelation from "./create-task-relation";

const relation = {
  sourceTaskId: "parent",
  targetTaskId: "child",
  relationType: "subtask",
} as const;
const link = { ...relation, confirmExisting: true };
const saved = { id: "saved", ...relation, createdAt: "2026-01-01T00:00:00Z" };
const conflict = () =>
  Response.json({ message: "Already linked" }, { status: 409 });

afterEach(() => {
  vi.restoreAllMocks();
});

it("sends only the relation and skips verification on success", async () => {
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json(saved));
  await expect(createTaskRelation(link)).resolves.toEqual(saved);
  expect(request).toHaveBeenCalledOnce();
  expect(JSON.parse(String(request.mock.calls[0][1]?.body))).toEqual(relation);
});

it.each([
  ["duplicate on retry", () => Promise.resolve(conflict())],
  [
    "post-commit failure",
    () => Promise.resolve(new Response(null, { status: 500 })),
  ],
  ["lost response", () => Promise.reject(new TypeError("Failed to fetch"))],
  ["incomplete response", () => Promise.resolve(new Response("{"))],
] as const)("confirms the saved link after %s", async (_, failure) => {
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockImplementationOnce(failure)
    .mockResolvedValueOnce(
      Response.json([
        { ...saved, id: "other", sourceTaskId: "elsewhere" },
        saved,
      ]),
    );
  await expect(createTaskRelation(link)).resolves.toMatchObject(saved);
  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[1][1]?.method).toBe("GET");
});

it.each([
  ["reversed", { ...saved, sourceTaskId: "child", targetTaskId: "parent" }],
  ["unrelated parent", { ...saved, sourceTaskId: "other" }],
  ["unrelated child", { ...saved, targetTaskId: "other" }],
  ["different relation", { ...saved, relationType: "blocks" }],
])("keeps the conflict when the link is %s", async (_, row) => {
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(conflict())
    .mockResolvedValueOnce(Response.json([row]));
  await expect(createTaskRelation(link)).rejects.toMatchObject({ status: 409 });
  expect(request).toHaveBeenCalledTimes(2);
});

it("keeps the original error when verification fails", async () => {
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(conflict())
    .mockRejectedValueOnce(new Error("offline"));
  await expect(createTaskRelation(link)).rejects.toMatchObject({ status: 409 });
  expect(request).toHaveBeenCalledTimes(2);
});

it.each([
  ["ordinary link", relation, 409],
  ["permission error", link, 403],
  ["missing task", link, 404],
] as const)("leaves %s failures unchanged", async (_, input, status) => {
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ message: "Rejected" }, { status }));
  await expect(createTaskRelation(input)).rejects.toMatchObject({ status });
  expect(request).toHaveBeenCalledOnce();
});
