import { afterEach, expect, it, vi } from "vite-plus/test";
import { onSessionExpired } from "./client";
import { api } from "./endpoints";

const auth = vi.hoisted(() => ({ token: "first-session" }));

vi.mock("../i18n", () => ({ i18n: { t: (key: string) => key } }));
vi.mock("../session", () => ({
  sessionStore: {
    get: () => ({
      session: { serverUrl: "https://kaneo.example", token: auth.token },
    }),
  },
}));

afterEach(() => {
  auth.token = "first-session";
  vi.unstubAllGlobals();
});

it.each(["2026-12-04T00:00:00.000Z", null])(
  "PATCHes only the task start date when it is %s",
  async (startDate) => {
    const fetch = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetch);

    await api.updateStartDate("task-1", startDate);

    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      "https://kaneo.example/api/task/task-1",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ startDate }),
      }),
    );
  },
);

it("does not retry a rejected PATCH with a full task update on an older instance", async () => {
  const fetch = vi.fn().mockResolvedValue(new Response("{}", { status: 404 }));
  vi.stubGlobal("fetch", fetch);
  await expect(api.updateStartDate("task-1", null)).rejects.toMatchObject({
    status: 404,
  });
  expect(fetch).toHaveBeenCalledOnce();
});

it("does not expire a newer session after a late 401", async () => {
  const expired = vi.fn();
  const remove = onSessionExpired(expired);
  const fetch = vi
    .fn()
    .mockImplementationOnce(async () => {
      auth.token = "new-session";
      return new Response("{}", { status: 401 });
    })
    .mockResolvedValueOnce(new Response("{}"));
  vi.stubGlobal("fetch", fetch);
  try {
    await expect(api.updateStartDate("task-1", null)).rejects.toMatchObject({
      status: 401,
    });
    expect(expired).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
    await api.updateStartDate("task-1", null);
    expect(fetch).toHaveBeenLastCalledWith(
      "https://kaneo.example/api/task/task-1",
      expect.objectContaining({
        method: "PATCH",
        headers: expect.objectContaining({
          Authorization: "Bearer new-session",
        }),
        body: JSON.stringify({ startDate: null }),
      }),
    );
  } finally {
    remove();
  }
});

it("sends the picker's zone when creating a task with a due day", async () => {
  const fetch = vi.fn().mockResolvedValue(new Response("{}"));
  vi.stubGlobal("fetch", fetch);
  const body = {
    title: "Due tomorrow",
    description: "",
    status: "to-do",
    priority: "low",
    dueDate: new Date(2030, 2, 10).toISOString(),
  };
  await api.createTask("project-1", body);
  expect(fetch).toHaveBeenCalledExactlyOnceWith(
    "https://kaneo.example/api/task/project-1",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({
        ...body,
        dueDateTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
    }),
  );
});

it("includes the local calendar zone when choosing a due day", async () => {
  const fetch = vi.fn().mockResolvedValue(new Response("{}"));
  vi.stubGlobal("fetch", fetch);
  const dueDate = new Date(2030, 2, 10).toISOString();
  await api.updateDueDate("task-1", dueDate);
  expect(fetch).toHaveBeenCalledExactlyOnceWith(
    "https://kaneo.example/api/task/due-date/task-1",
    expect.objectContaining({
      method: "PUT",
      body: JSON.stringify({
        dueDate,
        dueDateTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
    }),
  );
});

it("clears the due day without a timestamp or time zone", async () => {
  const fetch = vi.fn().mockResolvedValue(new Response("{}"));
  vi.stubGlobal("fetch", fetch);
  await api.updateDueDate("task-1", null);
  expect(fetch).toHaveBeenCalledExactlyOnceWith(
    "https://kaneo.example/api/task/due-date/task-1",
    expect.objectContaining({ method: "PUT", body: "{}" }),
  );
});
