import { afterEach, expect, it, vi } from "vite-plus/test";
import { api } from "./endpoints";

vi.mock("../i18n", () => ({ i18n: { t: (key: string) => key } }));
vi.mock("../session", () => ({
  sessionStore: {
    get: () => ({
      session: { serverUrl: "https://kaneo.example", token: "test" },
    }),
  },
}));

afterEach(() => vi.unstubAllGlobals());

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
