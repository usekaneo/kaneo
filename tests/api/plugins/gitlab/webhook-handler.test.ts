import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { handleGitlabWebhookRequest } from "../../../../apps/api/src/plugins/gitlab/webhook-handler";

const mocks = vi.hoisted(() => ({
  integrationFindFirst: vi.fn(),
  handleGitlabMergeRequestOpened: vi.fn(),
  handleGitlabMergeRequestClosed: vi.fn(),
  handleGitlabIssueUpdated: vi.fn(),
  handleGitlabIssueStateChanged: vi.fn(),
}));

vi.mock(
  "../../../../apps/api/src/plugins/gitlab/webhooks/issue-updated",
  () => ({
    handleGitlabIssueUpdated: mocks.handleGitlabIssueUpdated,
  }),
);

vi.mock(
  "../../../../apps/api/src/plugins/gitlab/webhooks/issue-state-changed",
  () => ({
    handleGitlabIssueStateChanged: mocks.handleGitlabIssueStateChanged,
  }),
);

vi.mock("../../../../apps/api/src/database", () => ({
  default: {
    query: {
      integrationTable: {
        findFirst: mocks.integrationFindFirst,
      },
    },
  },
}));

vi.mock(
  "../../../../apps/api/src/plugins/gitlab/webhooks/merge-request-opened",
  () => ({
    handleGitlabMergeRequestOpened: mocks.handleGitlabMergeRequestOpened,
  }),
);

vi.mock(
  "../../../../apps/api/src/plugins/gitlab/webhooks/merge-request-closed",
  () => ({
    handleGitlabMergeRequestClosed: mocks.handleGitlabMergeRequestClosed,
  }),
);

const secret = "webhook-secret";

function mergeRequest(draft: boolean, changes?: Record<string, unknown>) {
  return JSON.stringify({
    object_kind: "merge_request",
    object_attributes: {
      iid: 1,
      title: "Fix the Safari login button",
      description: null,
      url: "https://gitlab.com/acme/web/-/merge_requests/1",
      state: "opened",
      action: changes ? "update" : "open",
      draft: changes ? undefined : draft,
      source_branch: "kan-1",
    },
    changes,
    project: {
      name: "web",
      web_url: "https://gitlab.com/acme/web",
      path_with_namespace: "acme/web",
    },
  });
}

function issueEvent({
  action,
  eventType = "issue",
  confidential = false,
}: {
  action: string;
  eventType?: string;
  confidential?: boolean;
}) {
  return JSON.stringify({
    object_kind: "issue",
    event_type: eventType,
    object_attributes: {
      iid: 7,
      title: "Payment provider keys",
      description: "internal details",
      url: "https://gitlab.com/acme/web/-/issues/7",
      action,
      confidential,
    },
    changes: { title: { previous: "Old", current: "Payment provider keys" } },
    project: {
      name: "web",
      web_url: "https://gitlab.com/acme/web",
      path_with_namespace: "acme/web",
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.integrationFindFirst.mockResolvedValue({
    id: "integration-1",
    type: "gitlab",
    config: JSON.stringify({ webhookSecret: secret }),
  });
});

describe("GitLab merge request delivery", () => {
  it.each([
    { action: "opened", draft: true, moveTask: false },
    { action: "opened", draft: false, moveTask: true },
    { action: "updated", draft: true, moveTask: false },
    { action: "updated", draft: false, moveTask: true },
  ])(
    "$action with draft=$draft links the request with moveTask=$moveTask",
    async ({ action, draft, moveTask }) => {
      const changes =
        action === "updated"
          ? { draft: { previous: !draft, current: draft } }
          : undefined;
      const result = await handleGitlabWebhookRequest(
        "integration-1",
        mergeRequest(draft, changes),
        secret,
      );
      expect(result.success).toBe(true);
      expect(mocks.handleGitlabMergeRequestOpened).toHaveBeenCalledWith(
        expect.anything(),
        "integration-1",
        { moveTask },
      );
    },
  );

  it("ignores an update that does not touch the draft flag", async () => {
    await handleGitlabWebhookRequest(
      "integration-1",
      mergeRequest(false, { title: { previous: "a", current: "b" } }),
      secret,
    );

    expect(mocks.handleGitlabMergeRequestOpened).not.toHaveBeenCalled();
    expect(mocks.handleGitlabMergeRequestClosed).not.toHaveBeenCalled();
  });
});

describe("GitLab webhook authentication", () => {
  it.each(["webhook-secrex", "webhook", undefined, ""])(
    "rejects a mismatched or missing token (%s)",
    async (token) => {
      const result = await handleGitlabWebhookRequest(
        "integration-1",
        mergeRequest(false),
        token,
      );
      expect(result).toEqual({
        success: false,
        error: "Invalid webhook token",
      });
      expect(mocks.handleGitlabMergeRequestOpened).not.toHaveBeenCalled();
    },
  );

  it("rejects a token when the integration has no secret", async () => {
    mocks.integrationFindFirst.mockResolvedValueOnce({
      type: "gitlab",
      config: "{}",
    });
    const result = await handleGitlabWebhookRequest(
      "integration-1",
      mergeRequest(false),
      secret,
    );
    expect(result.success).toBe(false);
    expect(mocks.handleGitlabMergeRequestOpened).not.toHaveBeenCalled();
  });
});

describe("handleGitlabWebhookRequest handler failures", () => {
  it("reports a failing handler as a server error without its details", async () => {
    mocks.handleGitlabIssueStateChanged.mockRejectedValueOnce(
      new Error('duplicate key value violates unique constraint "task_pkey"'),
    );
    const log = vi
      .spyOn(console, "error")
      .mockImplementationOnce(() => undefined);

    const result = await handleGitlabWebhookRequest(
      "integration-1",
      issueEvent({ action: "close" }),
      secret,
    );

    expect(log).toHaveBeenCalledExactlyOnceWith(expect.any(String), {
      integrationId: "integration-1",
    });
    log.mockRestore();
    expect(result).toEqual({
      success: false,
      error: "Webhook handler failed",
      status: 500,
    });
  });
});

describe("handleGitlabWebhookRequest confidential issues", () => {
  it("passes a regular issue update to the handler", async () => {
    await handleGitlabWebhookRequest(
      "integration-1",
      issueEvent({ action: "update" }),
      secret,
    );

    expect(mocks.handleGitlabIssueUpdated).toHaveBeenCalledOnce();
  });

  it("drops an update marked confidential only by event type", async () => {
    const result = await handleGitlabWebhookRequest(
      "integration-1",
      issueEvent({
        action: "update",
        eventType: "confidential_issue",
      }),
      secret,
    );

    expect(result.success).toBe(true);
    expect(mocks.handleGitlabIssueUpdated).not.toHaveBeenCalled();
  });

  it("drops a confidential issue even without the event type", async () => {
    await handleGitlabWebhookRequest(
      "integration-1",
      issueEvent({ action: "close", confidential: true }),
      secret,
    );

    expect(mocks.handleGitlabIssueStateChanged).not.toHaveBeenCalled();
  });
});
