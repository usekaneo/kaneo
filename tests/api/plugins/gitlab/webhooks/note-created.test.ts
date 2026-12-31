import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { handleGitlabNoteCreated } from "../../../../../apps/api/src/plugins/gitlab/webhooks/note-created";

const mocks = vi.hoisted(() => ({
  values: vi.fn(() => ({ onConflictDoNothing: async () => undefined })),
  findExternalLink: vi.fn(),
}));
vi.mock("../../../../../apps/api/src/database", () => ({
  default: { insert: () => ({ values: mocks.values }) },
}));
vi.mock(
  "../../../../../apps/api/src/plugins/github/services/link-manager",
  () => ({
    findExternalLink: mocks.findExternalLink,
  }),
);
vi.mock(
  "../../../../../apps/api/src/plugins/gitlab/services/integration-lookup",
  () => ({
    findAllIntegrationsByGitlabProject: async () => [{ id: "integration-1" }],
  }),
);

function notePayload(
  overrides: {
    internal?: boolean;
    system?: boolean;
    eventType?: string;
  } = {},
) {
  return {
    event_type: overrides.eventType ?? "note",
    user: { username: "octocat" },
    object_attributes: {
      id: 10,
      note: "Reproduced on Firefox too.",
      noteable_type: "Issue",
      url: "https://gitlab.com/acme/web/-/issues/3#note_10",
      system: overrides.system ?? false,
      internal: overrides.internal ?? false,
    },
    issue: { iid: 3 },
    project: {
      name: "web",
      web_url: "https://gitlab.com/acme/web",
      path_with_namespace: "acme/web",
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findExternalLink.mockResolvedValue({
    id: "link-1",
    taskId: "task-1",
    metadata: JSON.stringify({ state: "opened" }),
  });
});

describe("handleGitlabNoteCreated", () => {
  it("copies a comment into the task activity", async () => {
    await handleGitlabNoteCreated(notePayload());

    expect(mocks.values).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        taskId: "task-1",
        externalSource: "gitlab",
        content: "Reproduced on Firefox too.",
      }),
    );
  });

  it.each([
    { internal: true },
    { eventType: "confidential_note" },
    { system: true },
  ])("excludes restricted or system notes (%o)", async (flags) => {
    await handleGitlabNoteCreated(notePayload(flags));
    expect(mocks.values).not.toHaveBeenCalled();
  });

  it("skips a note Kaneo posted itself", async () => {
    mocks.findExternalLink.mockResolvedValue({
      id: "link-1",
      taskId: "task-1",
      metadata: JSON.stringify({ syncedNoteIds: [10] }),
    });

    await handleGitlabNoteCreated(notePayload());

    expect(mocks.values).not.toHaveBeenCalled();
  });
});

vi.mock(
  "../../../../../apps/api/src/plugins/github/services/with-integration-link",
  () => ({
    withIntegrationLink: async (
      link: unknown,
      _integration: unknown,
      apply: (
        database: unknown,
        afterCommit: unknown,
        link: unknown,
      ) => Promise<unknown>,
    ) =>
      apply(
        (await import("../../../../../apps/api/src/database")).default,
        () => {},
        link,
      ),
  }),
);
