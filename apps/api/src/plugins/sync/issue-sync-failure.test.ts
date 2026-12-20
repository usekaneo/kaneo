import { expect, it } from "vite-plus/test";
import { issueSyncFailure } from "./issue-sync-failure";

it.each([
  [{ status: 404 }, "not_found"],
  [{ response: { status: 403 } }, "authorization"],
  [{ status: 429 }, "rate_limit"],
  [{ status: 503 }, "provider"],
  [{ code: "ECONNRESET" }, "network"],
  [{ name: "AbortError" }, "timeout"],
  [null, "unexpected"],
] as const)(
  "classifies a sync failure without serializing the exception",
  (error, category) => {
    expect(issueSyncFailure(error, "labels")).toMatchObject({
      stage: "labels",
      category,
    });
  },
);

it("keeps request credentials and arbitrary response data out of sync logs", () => {
  const value = "private-issue-data";
  const failure = {
    name: value,
    code: value,
    message: value,
    request: { url: value },
    response: { status: value, headers: { authorization: value } },
  };
  expect(issueSyncFailure(failure, "reconciliation")).toEqual({
    stage: "reconciliation",
    category: "unexpected",
  });
});
