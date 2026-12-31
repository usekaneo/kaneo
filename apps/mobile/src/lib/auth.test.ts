import { afterEach, expect, it, vi } from "vite-plus/test";
import { signInWithPassword } from "./auth";
import { sessionStore } from "./session";

vi.mock("./session", () => ({
  sessionStore: { get: () => ({ session: null }), save: vi.fn() },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const server = "https://kaneo.example";

it.each([
  { header: "header-token", expected: "header-token" },
  { header: null, expected: "body-token" },
])(
  "accepts a bearer token with header $header",
  async ({ header, expected }) => {
    const response = Response.json({ token: "body-token" });
    if (header) response.headers.set("set-auth-token", header);
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(response)
      .mockResolvedValueOnce(
        Response.json({ id: "u", name: "Ada", email: "ada@example.com" }),
      );
    vi.stubGlobal("fetch", fetch);
    await signInWithPassword(server, "ada@example.com", "test");
    expect(fetch).toHaveBeenLastCalledWith(
      server + "/api/user/me",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer " + expected,
        }),
      }),
    );
    expect(sessionStore.save).toHaveBeenCalledWith(
      expect.objectContaining({ token: expected, userId: "u" }),
    );
  },
);

it("preserves plain-text server errors without starting a session", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(new Response("Sign-in disabled", { status: 403 }));
  vi.stubGlobal("fetch", fetch);
  await expect(
    signInWithPassword(server, "ada@example.com", "test"),
  ).rejects.toMatchObject({
    message: "Sign-in disabled",
    status: 403,
    body: "Sign-in disabled",
  });
  expect(fetch).toHaveBeenCalledOnce();
  expect(sessionStore.save).not.toHaveBeenCalled();
});
