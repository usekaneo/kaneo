import { createHash, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { getSignedUrl } from "../../apps/api/node_modules/@aws-sdk/s3-request-presigner";
import db, { schema } from "../../apps/api/src/database";
import { publishEvent } from "../../apps/api/src/events";
import { mockAnonymousSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";
import { restrictToProjects } from "./helpers/project-access/restrict-to-projects";
import {
  assets,
  attachmentFixture,
  type AttachmentFixture,
  comments,
  PDF,
  PNG,
  stubStorageEnv,
  taskDescription,
  type Upload,
  waitForLockWaiters,
} from "./helpers/task-attachment";

vi.mock(
  "../../apps/api/node_modules/@aws-sdk/s3-request-presigner",
  async (original) => {
    const actual = await original<{ getSignedUrl: typeof getSignedUrl }>();
    return { ...actual, getSignedUrl: vi.fn(actual.getSignedUrl) };
  },
);
vi.mock("../../apps/api/src/events", async (original) => {
  const actual = await original<{ publishEvent: typeof publishEvent }>();
  return { ...actual, publishEvent: vi.fn(actual.publishEvent) };
});

beforeEach(async () => {
  await resetTestDatabase();
  stubStorageEnv();
  vi.mocked(getSignedUrl).mockClear();
  vi.mocked(publishEvent).mockClear();
});
afterEach(() => vi.unstubAllEnvs());

const events = () =>
  vi
    .mocked(publishEvent)
    .mock.calls.map(([name]) => name)
    .filter((name) => name.startsWith("comment.") || name.startsWith("task."));

async function apiKeyHeaders(userId: string, permissions: object) {
  const key = `test_${randomUUID()}`;
  await db.insert(schema.apikeyTable).values({
    referenceId: userId,
    userId,
    key: createHash("sha256").update(key).digest("base64url"),
    permissions: JSON.stringify(permissions),
    enabled: true,
    rateLimitEnabled: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  mockAnonymousSession();
  return { "x-api-key": key };
}

/** Every attachment request, so a denial can be asserted across all of them. */
function everyRequest(
  fixture: AttachmentFixture,
  attachmentId: string,
  headers: Record<string, string> = {},
  taskId = fixture.task.id,
) {
  const base = `/task-attachment/${taskId}`;
  const key = "workspace/a/project/b/task/c/comments/embed/x.png";
  return {
    reads: {
      list: () => fixture.request("GET", base, undefined, headers),
      download: () =>
        fixture.request(
          "GET",
          `${base}/${attachmentId}/download`,
          undefined,
          headers,
        ),
    },
    writes: {
      prepare: () =>
        fixture.request(
          "PUT",
          `/task/image-upload/${taskId}`,
          { ...PNG, surface: "comment", embed: true },
          headers,
        ),
      prepareReplacement: () =>
        fixture.request("PUT", `${base}/${attachmentId}/upload`, PNG, headers),
      finalize: () => fixture.request("POST", base, { ...PNG, key }, headers),
      replace: () =>
        fixture.request(
          "PUT",
          `${base}/${attachmentId}`,
          { ...PNG, key },
          headers,
        ),
      remove: () =>
        fixture.request(
          "DELETE",
          `${base}/${attachmentId}`,
          undefined,
          headers,
        ),
    },
  };
}

async function statuses(
  requests: Record<string, () => Promise<Response>>,
): Promise<Record<string, number>> {
  const result: Record<string, number> = {};
  for (const [name, send] of Object.entries(requests))
    result[name] = (await send()).status;
  return result;
}
const all = (requests: Record<string, unknown>, status: number) =>
  Object.fromEntries(Object.keys(requests).map((name) => [name, status]));

describe("task attachment authorization", () => {
  it("lets a restricted member's read-only API key list and download a private project", async () => {
    const fixture = await attachmentFixture();
    const { attachment } = await fixture.attach();
    await restrictToProjects(fixture.workspace.id, fixture.user.id, [
      fixture.project.id,
    ]);
    const headers = await apiKeyHeaders(fixture.user.id, { task: ["read"] });
    const { reads, writes } = everyRequest(fixture, attachment.id, headers);
    vi.mocked(getSignedUrl).mockClear();

    const list = await reads.list();
    expect(list.status).toBe(200);
    expect(await list.json()).toEqual([attachment]);
    expect((await reads.download()).status).toBe(200);
    expect(getSignedUrl).toHaveBeenCalledOnce();

    expect(await statuses(writes)).toEqual(all(writes, 403));
    expect(getSignedUrl).toHaveBeenCalledOnce();
    expect(await assets()).toHaveLength(1);
  });

  it("denies a key without task scope, a restricted project and a non-member without signing", async () => {
    const fixture = await attachmentFixture();
    const { attachment } = await fixture.attach();
    const stranger = await createWorkspaceMember();
    const { project: other } = await createProjectFixture({
      workspaceId: fixture.workspace.id,
    });
    vi.mocked(getSignedUrl).mockClear();

    const scoped = await apiKeyHeaders(fixture.user.id, { label: ["read"] });
    const noScope = everyRequest(fixture, attachment.id, scoped);
    expect(await statuses({ ...noScope.reads, ...noScope.writes })).toEqual(
      all({ ...noScope.reads, ...noScope.writes }, 403),
    );

    const outsider = await apiKeyHeaders(stranger.user.id, {
      task: ["read", "update"],
    });
    const foreign = everyRequest(fixture, attachment.id, outsider);
    for (const status of Object.values(
      await statuses({ ...foreign.reads, ...foreign.writes }),
    ))
      expect([403, 404]).toContain(status);

    await restrictToProjects(fixture.workspace.id, fixture.user.id, [other.id]);
    const own = await apiKeyHeaders(fixture.user.id, {
      task: ["read", "update"],
    });
    const hidden = everyRequest(fixture, attachment.id, own);
    expect(await statuses({ ...hidden.reads, ...hidden.writes })).toEqual(
      all({ ...hidden.reads, ...hidden.writes }, 403),
    );
    expect(getSignedUrl).not.toHaveBeenCalled();
  });

  it("finds nothing through a wrong task, a mismatched scope or a draft", async () => {
    const fixture = await attachmentFixture();
    const { attachment } = await fixture.attach();
    const [sibling] = await db
      .insert(schema.taskTable)
      .values({ title: "Sibling", projectId: fixture.project.id, number: 2 })
      .returning();
    vi.mocked(getSignedUrl).mockClear();

    const wrongTask = everyRequest(fixture, attachment.id, {}, sibling.id);
    expect((await wrongTask.reads.download()).status).toBe(404);
    expect((await wrongTask.writes.prepareReplacement()).status).toBe(404);
    expect((await wrongTask.writes.remove()).status).toBe(404);
    expect(await (await wrongTask.reads.list()).json()).toEqual([]);

    const { reads, writes } = everyRequest(fixture, attachment.id);
    const { project: other } = await createProjectFixture({
      workspaceId: fixture.workspace.id,
    });
    for (const change of [{ projectId: other.id }, { surface: "draft" }]) {
      await db.update(schema.assetTable).set(change);
      expect((await reads.download()).status).toBe(404);
      expect((await writes.prepareReplacement()).status).toBe(404);
      expect((await writes.remove()).status).toBe(404);
      expect(await (await reads.list()).json()).toEqual([]);
      await db
        .update(schema.assetTable)
        .set({ projectId: fixture.project.id, surface: "comment" });
    }
    expect(getSignedUrl).not.toHaveBeenCalled();
  });

  it("does not sign for a task that moves, or access revoked, while waiting", async () => {
    const fixture = await attachmentFixture();
    const { attachment } = await fixture.attach();
    const { project: other } = await createProjectFixture({
      workspaceId: fixture.workspace.id,
    });
    const { reads, writes } = everyRequest(fixture, attachment.id);
    vi.mocked(getSignedUrl).mockClear();

    let waiting: Promise<Response> | undefined;
    await db.transaction(async (tx) => {
      await tx
        .select()
        .from(schema.taskTable)
        .where(eq(schema.taskTable.id, fixture.task.id))
        .for("update");
      waiting = reads.download();
      await waitForLockWaiters(1);
      await tx
        .update(schema.taskTable)
        .set({ projectId: other.id })
        .where(eq(schema.taskTable.id, fixture.task.id));
    });
    expect((await waiting!).status).toBe(409);

    await db.transaction(async (tx) => {
      await tx
        .select()
        .from(schema.workspaceUserTable)
        .where(eq(schema.workspaceUserTable.userId, fixture.user.id))
        .for("update");
      waiting = writes.prepare();
      await waitForLockWaiters(1);
      await tx
        .delete(schema.workspaceUserTable)
        .where(eq(schema.workspaceUserTable.userId, fixture.user.id));
    });
    expect((await waiting!).status).toBe(403);
    expect(getSignedUrl).not.toHaveBeenCalled();
  });

  it("commits nothing when the task moves during verification", async () => {
    const fixture = await attachmentFixture();
    const upload = await fixture.prepare();
    fixture.storage.put(upload.key, PNG);
    const { project: other } = await createProjectFixture({
      workspaceId: fixture.workspace.id,
    });
    const head = fixture.storage.holdHead();
    const reached = head.reached();
    const pending = fixture.finalize(upload.key);
    await reached;
    await db
      .update(schema.taskTable)
      .set({ projectId: other.id })
      .where(eq(schema.taskTable.id, fixture.task.id));
    head.release();
    expect((await pending).status).toBe(400);
    expect(await assets()).toEqual([]);
    expect(await comments()).toEqual([]);
  });
});

describe("task attachment upload", () => {
  it("adds one comment and returns the attachment without its storage row", async () => {
    const fixture = await attachmentFixture();
    const { attachment, commentId } = await fixture.attach({
      text: "  See this  ",
    });
    expect(attachment).toEqual({
      id: expect.any(String),
      taskId: fixture.task.id,
      filename: "shot.png",
      mimeType: "image/png",
      size: 12,
      kind: "image",
      surface: "comment",
      createdBy: fixture.user.id,
      createdAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/),
      url: `http://localhost:1337/api/asset/${attachment.id}`,
    });
    expect(await comments()).toEqual([
      expect.objectContaining({
        id: commentId,
        userId: fixture.user.id,
        content: `See this\n\n![shot](${attachment.url})`,
      }),
    ]);
    expect(events()).toEqual(["comment.created"]);
  });

  it("appends a file card to the description, keeping its bytes", async () => {
    const fixture = await attachmentFixture();
    const { attachment, commentId } = await fixture.attach({
      file: PDF,
      placement: "description",
    });
    expect(commentId).toBeUndefined();
    expect(attachment).toMatchObject({
      kind: "attachment",
      surface: "description",
    });
    expect(await taskDescription(fixture.task.id)).toBe(
      `Start\n\n<kaneo-attachment url="${attachment.url}" filename="report.pdf" mime-type="application/pdf" size="20" />`,
    );
    expect(events()).toEqual(["task.description_changed"]);
  });

  it("appends HTML to a legacy HTML description, and removes it again", async () => {
    const fixture = await attachmentFixture();
    const legacy = "<p>Existing description</p>";
    await db.update(schema.taskTable).set({ description: legacy });
    const image = await fixture.attach({ placement: "description" });
    const file = await fixture.attach({
      file: PDF,
      placement: "description",
    });
    expect(await taskDescription(fixture.task.id)).toBe(
      `${legacy}\n\n<img src="${image.attachment.url}" alt="shot">\n\n<kaneo-attachment url="${file.attachment.url}" filename="report.pdf" mime-type="application/pdf" size="20">\n</kaneo-attachment>`,
    );
    for (const { attachment } of [image, file])
      expect((await fixture.remove(attachment.id)).status).toBe(200);
    expect(await taskDescription(fixture.task.id)).toBe(legacy);
  });

  it("returns the same result on retry without another HEAD, comment or re-add", async () => {
    const fixture = await attachmentFixture();
    const first = await fixture.attach({ text: "once" });
    const heads = fixture.storage.heads();
    await db.delete(schema.activityTable);
    const again = await fixture.finalize(first.key, { text: "again" });
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ attachment: first.attachment });
    expect(fixture.storage.heads()).toBe(heads);
    expect(await comments()).toEqual([]);
    expect(await assets()).toHaveLength(1);
  });

  it("never rewrites on changed metadata, and never deletes a live file under a lower limit", async () => {
    const fixture = await attachmentFixture();
    const { key } = await fixture.attach();
    const before = await assets();
    for (const change of [
      { filename: "other.png" },
      { size: 11 },
      { contentType: "image/jpeg" },
    ])
      expect((await fixture.finalize(key, change)).status).toBe(400);
    vi.stubEnv("S3_MAX_IMAGE_UPLOAD_BYTES", "4");
    expect((await fixture.finalize(key)).status).toBe(400);
    expect(await assets()).toEqual(before);
    expect(fixture.storage.objects.has(key)).toBe(true);
  });

  it("rejects wrong folders, other users' keys and mixed routes before HEAD", async () => {
    const fixture = await attachmentFixture();
    const embed = await fixture.prepare();
    const ordinary = (await (
      await fixture.request("PUT", `/task/image-upload/${fixture.task.id}`, {
        ...PNG,
        surface: "comment",
      })
    ).json()) as Upload;
    fixture.storage.put(embed.key, PNG);
    fixture.storage.put(ordinary.key, PNG);
    expect(embed.key).toContain("/comments/embed/");
    expect(ordinary.key).not.toContain("/embed/");

    const ordinaryFinalize = (key: string) =>
      fixture.request(
        "POST",
        `/task/image-upload/${fixture.task.id}/finalize`,
        { ...PNG, surface: "comment", key },
      );
    expect((await ordinaryFinalize(embed.key)).status).toBe(400);
    expect((await fixture.finalize(ordinary.key)).status).toBe(400);
    expect(
      (await fixture.finalize(embed.key, { placement: "description" })).status,
    ).toBe(400);
    for (const suffix of ["../x.png", "nested/x.png", ".hidden"])
      expect(
        (await fixture.finalize(embed.key.replace(/[^/]+$/, () => suffix)))
          .status,
      ).toBe(400);
    expect(fixture.storage.heads()).toBe(0);

    expect((await ordinaryFinalize(ordinary.key)).status).toBe(200);
    expect((await fixture.finalize(embed.key)).status).toBe(200);
    const heads = fixture.storage.heads();
    await db
      .update(schema.assetTable)
      .set({ createdBy: null })
      .where(eq(schema.assetTable.objectKey, embed.key));
    expect((await fixture.finalize(embed.key)).status).toBe(400);
    expect(fixture.storage.heads()).toBe(heads);
  });

  it.each([
    { name: "a missing object", stored: undefined, status: 400 },
    { name: "a wrong size", stored: { ...PNG, size: 13 }, status: 400 },
    {
      name: "a wrong type",
      stored: { ...PNG, contentType: "image/gif" },
      status: 400,
    },
  ])("records nothing for $name", async ({ stored, status }) => {
    const fixture = await attachmentFixture();
    const upload = await fixture.prepare();
    if (stored) fixture.storage.put(upload.key, stored);
    expect((await fixture.finalize(upload.key)).status).toBe(status);
    expect(await assets()).toEqual([]);
    expect(await comments()).toEqual([]);
  });

  it("answers 503 without provider details when storage fails", async () => {
    const fixture = await attachmentFixture();
    const upload = await fixture.prepare();
    fixture.storage.send.mockRejectedValue(
      new Error("https://storage.example.test/?credential=secret"),
    );
    const response = await fixture.finalize(upload.key);
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("secret");
  });

  it("rolls back when the rendered comment is too long or cannot render", async () => {
    const fixture = await attachmentFixture();
    const upload = await fixture.prepare();
    fixture.storage.put(upload.key, PNG);
    const embedLength = "![shot](http://localhost:1337/api/asset/)".length + 24;
    for (const [text, status] of [
      ["a".repeat(10_000), 400],
      ["a".repeat(10_000 - embedLength - 1), 400],
      ["```\nunclosed", 409],
    ] as const) {
      expect((await fixture.finalize(upload.key, { text })).status).toBe(
        status,
      );
      expect(await assets()).toEqual([]);
      expect(await comments()).toEqual([]);
    }
    expect(events()).toEqual([]);
    const fits = "a".repeat(10_000 - embedLength - 2);
    expect((await fixture.finalize(upload.key, { text: fits })).status).toBe(
      200,
    );
    expect((await comments())[0].content).toHaveLength(10_000);
  });

  it("leaves a description that ends in literal code unchanged", async () => {
    const fixture = await attachmentFixture();
    await db.update(schema.taskTable).set({ description: "```\nunclosed" });
    const upload = await fixture.prepare(PNG, "description");
    fixture.storage.put(upload.key, PNG);
    const response = await fixture.finalize(upload.key, {
      placement: "description",
    });
    expect(response.status).toBe(409);
    expect(await taskDescription(fixture.task.id)).toBe("```\nunclosed");
    expect(await assets()).toEqual([]);
  });

  it("validates fields before touching storage", async () => {
    const fixture = await attachmentFixture();
    const { attachment } = await fixture.attach();
    const prepare = (body: object) =>
      fixture.request("PUT", `/task/image-upload/${fixture.task.id}`, {
        ...PNG,
        surface: "comment",
        embed: true,
        ...body,
      });
    const invalid = [
      { filename: " " },
      { filename: "a\nb.png" },
      { filename: "a".repeat(256) },
      { contentType: "image/png\u0000" },
      { size: 1.5 },
      { size: 0 },
      { size: 2048 },
    ];
    vi.mocked(getSignedUrl).mockClear();
    for (const body of invalid) {
      expect((await prepare(body)).status, JSON.stringify(body)).toBe(400);
      expect((await fixture.finalize("k", body)).status).toBe(400);
      expect(
        (
          await fixture.request(
            "PUT",
            `${fixture.base}/${attachment.id}/upload`,
            { ...PNG, ...body },
          )
        ).status,
      ).toBe(400);
    }
    expect(
      (await fixture.finalize("k", { placement: "description", text: "t" }))
        .status,
    ).toBe(400);
    for (const extra of [{ text: "t" }, { placement: "comment" }])
      expect((await fixture.replace(attachment.id, "k", extra)).status).toBe(
        400,
      );
    expect(getSignedUrl).not.toHaveBeenCalled();
  });

  it("signs with no-store and an expiry matching the signature", async () => {
    const fixture = await attachmentFixture();
    const { attachment } = await fixture.attach();
    const signers = [
      fixture.request("PUT", `/task/image-upload/${fixture.task.id}`, {
        ...PNG,
        surface: "comment",
      }),
      fixture.request("PUT", `${fixture.base}/${attachment.id}/upload`, PNG),
      fixture.request("GET", `${fixture.base}/${attachment.id}/download`),
      fixture.request("POST", `/task/draft-upload/${fixture.project.id}`, {
        ...PNG,
        surface: "description",
      }),
    ];
    for (const pending of signers) {
      const response = await pending;
      expect(response.status, await response.clone().text()).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      const body = (await response.json()) as {
        url?: string;
        uploadUrl?: string;
        expiresAt: string;
      };
      const url = new URL(body.uploadUrl ?? body.url ?? "");
      const signedAt = url.searchParams
        .get("X-Amz-Date")!
        .replace(
          /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/,
          "$1-$2-$3T$4:$5:$6Z",
        );
      expect(Date.parse(body.expiresAt)).toBe(
        Date.parse(signedAt) +
          Number(url.searchParams.get("X-Amz-Expires")) * 1000,
      );
    }
  });

  it("describes a download without exposing the key outside the signed URL", async () => {
    const fixture = await attachmentFixture();
    const { attachment, key } = await fixture.attach();
    const response = await fixture.request(
      "GET",
      `${fixture.base}/${attachment.id}/download`,
    );
    const body = (await response.json()) as Record<string, string>;
    expect(body).toEqual({
      method: "GET",
      url: expect.stringContaining(key),
      expiresAt: expect.any(String),
      filename: "shot.png",
      mimeType: "image/png",
      size: 12,
    });
    expect(
      new URL(body.url).searchParams.get("response-content-disposition"),
    ).toBe(`attachment; filename="shot.png"; filename*=UTF-8''shot.png`);
    const list = await fixture.request("GET", fixture.base);
    expect(await list.text()).not.toContain(key);
  });

  it("requires the plan for writes only", async () => {
    const fixture = await attachmentFixture();
    const { attachment } = await fixture.attach();
    vi.stubEnv("KANEO_CLOUD", "true");
    vi.stubEnv("CREEM_API_KEY", "creem_test_dummy");
    vi.stubEnv("CREEM_WEBHOOK_SECRET", "whsec_dummy");
    await db.insert(schema.workspaceBillingTable).values({
      workspaceId: fixture.workspace.id,
      trialEndsAt: new Date(0),
    });
    const { reads, writes } = everyRequest(fixture, attachment.id);
    const { remove, ...gated } = writes;
    expect(await statuses(gated)).toEqual(all(gated, 402));
    expect(await statuses(reads)).toEqual(all(reads, 200));
    expect((await remove()).status).toBe(200);
  });
});
