import { createHmac } from "node:crypto";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { handleGiteaWebhookRequest } from "./webhook-handler";
import { handleGiteaIssueStateChanged } from "./webhooks/issue-state-changed";

const secret = "local-webhook-test";
vi.mock("../../database", () => ({
  default: {
    query: {
      integrationTable: {
        findFirst: async () => ({
          type: "gitea",
          id: "integration-1",
          config: JSON.stringify({ webhookSecret: secret }),
        }),
      },
    },
  },
}));
vi.mock("./webhooks/issue-state-changed", () => ({
  handleGiteaIssueStateChanged: vi.fn(),
}));

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

function deliver(action: string, key = secret) {
  const body = JSON.stringify({ action, repository: {}, issue: { number: 2 } });
  const signature = createHmac("sha256", key).update(body).digest("hex");
  return handleGiteaWebhookRequest("integration-1", body, signature, "issues");
}

it("delivers a signed close once", async () => {
  expect(await deliver("closed")).toEqual({ success: true });
  expect(handleGiteaIssueStateChanged).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ action: "closed" }),
    "integration-1",
  );
});

it("rejects a delivery signed with another secret", async () => {
  expect(await deliver("reopened", "other-secret")).toEqual({
    success: false,
    error: "Invalid webhook signature",
  });
  expect(handleGiteaIssueStateChanged).not.toHaveBeenCalled();
});

it("reports a failed task update as a server error without leaking its contents", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(handleGiteaIssueStateChanged).mockRejectedValueOnce(
    new Error("Private task"),
  );
  expect(await deliver("reopened")).toEqual({
    success: false,
    error: "Webhook handler failed",
    status: 500,
  });
  expect(handleGiteaIssueStateChanged).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ action: "reopened" }),
    "integration-1",
  );
  expect(log).toHaveBeenCalledWith(expect.any(String), {
    integrationId: "integration-1",
  });
});
