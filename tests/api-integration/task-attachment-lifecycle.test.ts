import { eq } from "drizzle-orm";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { publishEvent } from "../../apps/api/src/events";
import { resetTestDatabase } from "./helpers/database";
import {
  assets,
  type Attachment,
  attachmentFixture,
  type AttachmentFixture,
  comments,
  leases,
  PDF,
  PNG,
  queued,
  stubStorageEnv,
  taskDescription,
} from "./helpers/task-attachment";

vi.mock("../../apps/api/src/events", async (original) => {
  const actual = await original<{ publishEvent: typeof publishEvent }>();
  return { ...actual, publishEvent: vi.fn(actual.publishEvent) };
});

beforeEach(async () => {
  await resetTestDatabase();
  stubStorageEnv();
  vi.mocked(publishEvent).mockClear();
});
afterEach(() => vi.unstubAllEnvs());

const events = () =>
  vi
    .mocked(publishEvent)
    .mock.calls.map(([name]) => name)
    .filter((name) => name.startsWith("comment.") || name.startsWith("task."))
    .sort();

const addComment = async (
  fixture: AttachmentFixture,
  content: string,
  extra: Partial<typeof schema.activityTable.$inferInsert> = {},
) =>
  (
    await db
      .insert(schema.activityTable)
      .values({
        taskId: fixture.task.id,
        userId: fixture.user.id,
        type: "comment",
        content,
        ...extra,
      })
      .returning()
  )[0];

const setDescription = (fixture: AttachmentFixture, description: string) =>
  db
    .update(schema.taskTable)
    .set({ description })
    .where(eq(schema.taskTable.id, fixture.task.id));

const snapshot = async (fixture: AttachmentFixture) => ({
  description: await taskDescription(fixture.task.id),
  comments: await comments(),
  assets: await assets(),
  queued: await queued(),
});

async function replaceWith(
  fixture: AttachmentFixture,
  attachmentId: string,
  file = PNG,
) {
  const upload = await fixture.prepareReplacement(attachmentId, file);
  fixture.storage.put(upload.key, file);
  return {
    upload,
    response: await fixture.replace(attachmentId, upload.key, file),
  };
}

describe("replacing a task attachment", () => {
  it("swaps the bytes behind the same URL and queues the old key", async () => {
    const fixture = await attachmentFixture();
    const { attachment, key } = await fixture.attach();
    const comment = (await comments())[0];
    vi.mocked(publishEvent).mockClear();
    const next = { ...PNG, filename: "newer.png", size: 30 };
    const { upload, response } = await replaceWith(
      fixture,
      attachment.id,
      next,
    );
    expect(response.status, await response.clone().text()).toBe(200);
    expect(upload.key).toMatch(
      new RegExp(
        `/task/${fixture.task.id}/replacements/${attachment.id}/[0-9a-f]{16}/`,
      ),
    );
    expect(await response.json()).toEqual({
      ...attachment,
      filename: "newer.png",
      size: 30,
    });
    expect(await queued()).toEqual([key]);
    expect(await leases()).toContain(`storage-retired:${key}`);
    expect(await comments()).toEqual([comment]);
    expect(events()).toEqual([]);

    const heads = fixture.storage.heads();
    const retry = await fixture.replace(attachment.id, upload.key, next);
    expect(retry.status).toBe(200);
    expect(fixture.storage.heads()).toBe(heads);
    expect((await fixture.replace(attachment.id, upload.key, PNG)).status).toBe(
      400,
    );
  });

  it("refuses a stale version, a kind change and a foreign key before HEAD", async () => {
    const fixture = await attachmentFixture();
    const { attachment, key } = await fixture.attach();
    const stale = await fixture.prepareReplacement(attachment.id);
    fixture.storage.put(stale.key, PNG);
    expect(
      (
        await fixture.request(
          "PUT",
          `${fixture.base}/${attachment.id}/upload`,
          PDF,
        )
      ).status,
    ).toBe(400);
    expect((await replaceWith(fixture, attachment.id)).response.status).toBe(
      200,
    );
    const heads = fixture.storage.heads();
    expect((await fixture.replace(attachment.id, stale.key)).status).toBe(409);
    expect((await fixture.replace(attachment.id, key)).status).toBe(400);
    const current = await fixture.prepareReplacement(attachment.id);
    expect(
      (await fixture.replace(attachment.id, current.key, PDF)).status,
    ).toBe(400);
    expect(fixture.storage.heads()).toBe(heads);

    fixture.storage.put(current.key, { ...PDF, size: PNG.size });
    expect((await fixture.replace(attachment.id, current.key)).status).toBe(
      400,
    );
  });

  it.each(["another author", "an imported comment", "a legacy comment"])(
    "is blocked by %s, at prepare and at finalize",
    async (kind) => {
      const fixture = await attachmentFixture();
      const { attachment } = await fixture.attach({
        placement: "description",
      });
      const upload = await fixture.prepareReplacement(attachment.id);
      fixture.storage.put(upload.key, PNG);
      const link = `[file](${attachment.url})`;
      let location: string;
      if (kind === "a legacy comment") {
        const [row] = await db
          .insert(schema.commentTable)
          .values({
            taskId: fixture.task.id,
            userId: fixture.user.id,
            content: link,
          })
          .returning();
        location = row.id;
      } else {
        location = (
          await addComment(
            fixture,
            link,
            kind === "another author"
              ? { userId: null }
              : { externalSource: "jira", externalUserName: "Ada" },
          )
        ).id;
      }
      const prepare = await fixture.request(
        "PUT",
        `${fixture.base}/${attachment.id}/upload`,
        PNG,
      );
      expect(prepare.status).toBe(403);
      const body = await prepare.text();
      expect(body).toContain(location);
      expect(body).not.toContain("[file]");
      expect((await fixture.replace(attachment.id, upload.key)).status).toBe(
        403,
      );
      expect(fixture.storage.heads()).toBe(1);
    },
  );
});

describe("deleting a task attachment", () => {
  it("removes every embed, then the file, and keeps the rest byte for byte", async () => {
    const fixture = await attachmentFixture();
    const { attachment, key, commentId } = await fixture.attach();
    const other = await fixture.attach({ file: PDF });
    await db
      .update(schema.assetTable)
      .set({ activityId: commentId })
      .where(eq(schema.assetTable.id, other.attachment.id));
    const image = `![shot](${attachment.url})`;
    await setDescription(fixture, `Start\r\n${image}\r\nEnd ${image} tail  `);
    const mixed = await addComment(fixture, `keep\n\n${image}`);
    vi.mocked(publishEvent).mockClear();

    const response = await fixture.remove(attachment.id);
    expect(response.status, await response.clone().text()).toBe(200);
    const body = (await response.json()) as {
      attachment: Attachment;
      descriptionChanged: boolean;
      updatedCommentIds: string[];
      deletedCommentIds: string[];
    };
    expect(body).toEqual({
      attachment,
      descriptionChanged: true,
      updatedCommentIds: [mixed.id],
      deletedCommentIds: [commentId],
    });
    expect(await taskDescription(fixture.task.id)).toBe("Start\r\nEnd  tail  ");
    expect((await comments()).map(({ id, content }) => [id, content])).toEqual(
      expect.arrayContaining([
        [mixed.id, "keep"],
        [expect.any(String), expect.stringContaining(other.attachment.url)],
      ]),
    );
    expect(await comments()).toHaveLength(2);
    expect((await assets()).map((asset) => asset.id)).toEqual([
      other.attachment.id,
    ]);
    expect(await queued()).toContain(key);
    expect(await leases()).toEqual(
      expect.arrayContaining([
        `storage-removed:${attachment.id}`,
        `storage-retired:${key}`,
      ]),
    );
    expect(await leases()).not.toContain(`storage-orphan:${key}`);
    expect(events()).toEqual([
      "comment.deleted",
      "comment.updated",
      "task.description_changed",
    ]);
    expect((await fixture.remove(attachment.id)).status).toBe(404);

    // A stale editor cannot put the removed file back.
    const restore = await fixture.request(
      "PUT",
      `/task/description/${fixture.task.id}`,
      { description: image },
    );
    expect(restore.status).toBe(400);
  });

  it.each([
    ["another author's comment", { userId: null }, "![a]($url)"],
    ["an imported comment", { externalSource: "jira" }, "![a]($url)"],
    ["a system activity", { type: "title_changed" }, "![a]($url)"],
    ["a plain link in an own comment", {}, "[a]($url)"],
    ["a literal copy beside a real embed", {}, "`![a]($url)` ![a]($url)"],
  ])("changes nothing when blocked by %s", async (_name, extra, template) => {
    const fixture = await attachmentFixture();
    const { attachment } = await fixture.attach({ placement: "description" });
    const blocker = await addComment(
      fixture,
      template.replaceAll("$url", attachment.url),
      extra,
    );
    const own = await addComment(fixture, `![own](${attachment.url})`);
    const before = await snapshot(fixture);
    vi.mocked(publishEvent).mockClear();
    const response = await fixture.remove(attachment.id);
    expect(response.status).toBe(409);
    expect(await response.text()).toContain(blocker.id);
    expect(await snapshot(fixture)).toEqual(before);
    expect(before.comments.map((row) => row.id)).toContain(own.id);
    expect(events()).toEqual([]);
  });

  it("changes nothing when the description only links to the file", async () => {
    const fixture = await attachmentFixture();
    const { attachment } = await fixture.attach();
    await setDescription(fixture, `See ${attachment.url}`);
    const before = await snapshot(fixture);
    const response = await fixture.remove(attachment.id);
    expect(response.status).toBe(409);
    expect(await response.text()).toContain("description");
    expect(await snapshot(fixture)).toEqual(before);
  });

  it.each([
    [
      "a percent-encoded id",
      (url: string, id: string) =>
        `![a](${url.replace(id, `%${id.charCodeAt(0).toString(16)}${id.slice(1)}`)})`,
    ],
    [
      "a percent-encoded path",
      (url: string) => `![a](${url.replace("/api/asset/", "/api/%61sset/")})`,
    ],
    [
      "a dot segment",
      (url: string) => `![a](${url.replace("/api/asset/", "/api/./asset/")})`,
    ],
    [
      "an HTML entity",
      (url: string, id: string) =>
        `<img src="${url.replace(id, `&#${id.charCodeAt(0)};${id.slice(1)}`)}">`,
    ],
  ])("sees %s as a reference to the file", async (_name, obfuscate) => {
    const fixture = await attachmentFixture();
    const { attachment } = await fixture.attach({ placement: "description" });
    const blocker = await addComment(
      fixture,
      obfuscate(attachment.url, attachment.id),
      { userId: null },
    );
    const before = await snapshot(fixture);

    const prepare = await fixture.request(
      "PUT",
      `${fixture.base}/${attachment.id}/upload`,
      PNG,
    );
    expect(prepare.status).toBe(403);
    const removal = await fixture.remove(attachment.id);
    expect(removal.status).toBe(409);
    expect(await removal.text()).toContain(blocker.id);
    expect(await snapshot(fixture)).toEqual(before);
  });

  it("leaves no blank lines after removing an appended embed", async () => {
    const fixture = await attachmentFixture();
    await setDescription(fixture, "keep\n");
    const { attachment } = await fixture.attach({ placement: "description" });

    expect((await fixture.remove(attachment.id)).status).toBe(200);
    expect(await taskDescription(fixture.task.id)).toBe("keep");
  });

  it("removes embeds the web editor wrote for a browser upload", async () => {
    vi.stubEnv("KANEO_API_URL", "");
    const fixture = await attachmentFixture();
    const route = `http://192.168.1.5:1337/api/task/image-upload/${fixture.task.id}`;
    const send = async (method: string, url: string, body: object) =>
      (
        await fixture.app.request(url, {
          method,
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        })
      ).json() as Promise<{ key: string; url: string; id: string }>;
    const body = { ...PNG, surface: "description" };
    const { key } = await send("PUT", route, body);
    fixture.storage.put(key, PNG);
    const asset = await send("POST", `${route}/finalize`, { ...body, key });
    expect(asset.url).toBe(`http://192.168.1.5:1337/api/asset/${asset.id}`);
    await setDescription(
      fixture,
      `![shot](${asset.url})\n\n<kaneo-attachment url="${asset.url}" filename="shot.png" mime-type="image/png" size="12" />\n`,
    );

    const response = await fixture.app.request(
      `http://127.0.0.1:1337/api${fixture.base}/${asset.id}`,
      { method: "DELETE" },
    );
    expect(response.status, await response.clone().text()).toBe(200);
    expect((await taskDescription(fixture.task.id))?.trim()).toBe("");
  });

  it("embeds the public address, not the one the request came through", async () => {
    vi.stubEnv("KANEO_API_URL", "");
    const fixture = await attachmentFixture();
    const upload = await fixture.prepare();
    fixture.storage.put(upload.key, PNG);
    const response = await fixture.app.request(
      `http://127.0.0.1:1337/api${fixture.base}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...PNG, key: upload.key }),
      },
    );
    const { attachment } = (await response.json()) as {
      attachment: Attachment;
    };
    const url = `http://localhost:1337/api/asset/${attachment.id}`;
    expect(attachment.url).toBe(url);
    expect((await comments())[0].content).toBe(`![shot](${url})`);
  });

  it.each([
    ["the rest of its line", " "],
    ["the next line", "\n"],
  ])(
    "changes nothing when %s would become a link definition",
    async (_name, gap) => {
      const fixture = await attachmentFixture();
      const { attachment } = await fixture.attach();
      await setDescription(
        fixture,
        `![x](${attachment.url})${gap}[status]: pending\n\nSee [status].`,
      );
      const before = await snapshot(fixture);
      expect((await fixture.remove(attachment.id)).status).toBe(409);
      expect(await snapshot(fixture)).toEqual(before);
    },
  );

  it("ignores and leaves links held by another task", async () => {
    const fixture = await attachmentFixture();
    const { attachment } = await fixture.attach();
    const link = `[a](${attachment.url})`;
    const [sibling] = await db
      .insert(schema.taskTable)
      .values({
        title: "Sibling",
        projectId: fixture.project.id,
        description: link,
        number: 2,
      })
      .returning();
    expect((await fixture.remove(attachment.id)).status).toBe(200);
    expect(await taskDescription(sibling.id)).toBe(link);
    expect(await comments()).toEqual([]);
  });
});
