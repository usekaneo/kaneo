import { createHmac } from "node:crypto";
import { App } from "octokit";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { handleGitHubWebhook } from "./webhook-handler";
import { handleIssueStateChanged } from "./webhooks/issue-state-changed";

const secret = "local-webhook-test";
const app = new App({
  appId: 1,
  privateKey: "unused-for-receiving-events",
  webhooks: { secret },
});
vi.mock("../../instance-github/get-saved-github-app", () => ({
  getSavedGithubApp: async () => null,
}));
vi.mock("./utils/github-app", () => ({
  getEnvironmentApp: () => app,
  getGithubApp: () => app,
}));
vi.mock("./webhooks/issue-state-changed", () => ({
  handleIssueStateChanged: vi.fn(),
}));

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

function deliver(action: string, key = secret) {
  const payload = { action, issue: { number: 2, title: "Private issue" } };
  const body = JSON.stringify(payload);
  const signature = createHmac("sha256", key).update(body).digest("hex");
  return handleGitHubWebhook(
    body,
    `sha256=${signature}`,
    "issues",
    "delivery-1",
  );
}

it("delivers a signed close once", async () => {
  expect(await deliver("closed")).toEqual({ success: true });
  expect(handleIssueStateChanged).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ action: "closed" }),
  );
});

it("rejects an invalid signature without logging the delivery", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await deliver("closed", "other-secret")).toMatchObject({
    success: false,
  });
  expect(handleIssueStateChanged).not.toHaveBeenCalled();
  expect(log.mock.calls.flat().join(" ")).not.toContain("Private issue");
  expect(log).toHaveBeenCalledWith(expect.any(String));
});

it("keeps the failed task update out of the response and logs", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(handleIssueStateChanged).mockRejectedValueOnce(
    new Error("Private task"),
  );
  const result = await deliver("reopened");
  expect(handleIssueStateChanged).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ action: "reopened" }),
  );
  expect(result.success).toBe(false);
  expect(result.error).not.toContain("Private task");
  expect(log).toHaveBeenCalledWith(expect.any(String));
  expect(log.mock.calls.flat().join(" ")).not.toContain("Private task");
});
