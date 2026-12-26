// @vitest-environment node
// jsdom does not allow replacing `window`, which these tests need to do.
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { handleUnauthorized } from "@/lib/http-error";
import { signOutState } from "@/lib/sign-out-state";
import { QueryClient } from "@tanstack/react-query";
import createSignOut from "./use-sign-out";

const m = vi.hoisted(() => ({
  signOut: vi.fn(),
  getIdToken: vi.fn(),
  navigate: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  drain: vi.fn(),
  clear: vi.fn(),
}));

const client = new QueryClient();
const privateKey = ["tasks", "project-1"];

vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useMutation: ({ mutationFn }: { mutationFn: () => Promise<unknown> }) => ({
    mutateAsync: mutationFn,
  }),
  useQueryClient: () => client,
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => m.navigate }));
vi.mock("@/lib/auth-client", () => ({
  authClient: {
    useSession: () => ({ data: { user: { id: "user" } } }),
    signOut: m.signOut,
  },
}));
vi.mock("@/fetchers/oauth/get-id-token", () => ({ getIdToken: m.getIdToken }));
vi.mock("@/lib/description-save-queue", () => ({
  descriptionSaveQueue: { pause: m.pause, drain: m.drain, clear: m.clear },
}));
vi.mock("@/lib/i18n", () => ({ i18n: { t: (key: string) => key } }));

const location = {
  origin: "https://kaneo.example.test",
  pathname: "/dashboard",
  search: "",
  hash: "",
  href: "https://kaneo.example.test/dashboard",
  replace: vi.fn(),
};

beforeEach(() => {
  vi.resetAllMocks();
  client.setQueryData(privateKey, ["private task"]);
  signOutState.isRedirecting = false;
  location.href = "https://kaneo.example.test/dashboard";
  vi.stubGlobal("window", { location });
  m.pause.mockReturnValue(m.resume);
  m.drain.mockResolvedValue(true);
  m.getIdToken.mockResolvedValue({ idToken: "test-id-token" });
  m.signOut.mockResolvedValue({ data: { success: true }, error: null });
});

afterEach(() => {
  signOutState.isRedirecting = false;
  client.clear();
  vi.unstubAllGlobals();
});

describe("sign-out", () => {
  it("protects the IdP navigation from 401s during and after local sign-out", async () => {
    let hrefAtRemoval: string | undefined;
    const unsubscribe = client.getQueryCache().subscribe(({ type }) => {
      if (type === "removed") hrefAtRemoval = location.href;
    });
    m.getIdToken.mockImplementation(async () => {
      handleUnauthorized();
      return { idToken: "test-id-token" };
    });
    m.signOut.mockImplementation(async () => {
      expect(signOutState.isRedirecting).toBe(true);
      expect(m.getIdToken).toHaveBeenCalledTimes(1);
      handleUnauthorized();
      return { data: { success: true }, error: null };
    });

    const signOut = createSignOut(
      "https://idp.example.test/logout?client_id=kaneo",
    );
    await signOut.mutateAsync();
    unsubscribe();
    expect(hrefAtRemoval).toBe("https://kaneo.example.test/dashboard");
    expect(client.getQueryData(privateKey)).toBeUndefined();
    // Cache cleanup and session listeners can still receive 401s until unload.
    handleUnauthorized();

    const url = new URL(location.href);
    expect(url.origin + url.pathname).toBe("https://idp.example.test/logout");
    expect(url.searchParams.get("client_id")).toBe("kaneo");
    expect(url.searchParams.get("id_token_hint")).toBe("test-id-token");
    expect(url.searchParams.get("post_logout_redirect_uri")).toBe(
      "https://kaneo.example.test/auth/sign-in",
    );
    expect(location.replace).not.toHaveBeenCalled();
    expect(m.navigate).not.toHaveBeenCalled();
    expect(m.clear).toHaveBeenCalledTimes(1);
    expect(m.resume).toHaveBeenCalledTimes(1);
  });

  it("still logs out at the IdP when the ID token is unavailable", async () => {
    m.getIdToken.mockRejectedValue(new Error("Token unavailable"));

    const signOut = createSignOut("https://idp.example.test/logout");
    await signOut.mutateAsync();

    expect(m.signOut).toHaveBeenCalledTimes(1);
    expect(new URL(location.href).searchParams.has("id_token_hint")).toBe(
      false,
    );
    expect(signOutState.isRedirecting).toBe(true);
  });

  it.each(["response", "network"])(
    "restores ordinary unauthorized navigation after a %s failure",
    async (failure) => {
      if (failure === "response") {
        m.signOut.mockResolvedValue({ error: { message: "Sign-out failed" } });
      } else {
        m.signOut.mockRejectedValue(new Error("Sign-out failed"));
      }

      const signOut = createSignOut("https://idp.example.test/logout");
      await expect(signOut.mutateAsync()).rejects.toThrow("Sign-out failed");

      expect(signOutState.isRedirecting).toBe(false);
      expect(location.href).toBe("https://kaneo.example.test/dashboard");
      expect(m.clear).not.toHaveBeenCalled();
      expect(client.getQueryData(privateKey)).toEqual(["private task"]);
      expect(m.resume).toHaveBeenCalledTimes(1);
      handleUnauthorized();
      expect(location.replace).toHaveBeenCalledWith(
        "/auth/sign-in?redirect=%2Fdashboard",
      );
    },
  );

  it("leaves the app before local sign-out and drops private data after it succeeds", async () => {
    client.setQueryData(["config"], { public: true });
    client.setQueryData(["instance-status"], "ready");
    client.getMutationCache().build(client, {});
    m.signOut.mockImplementation(async () => {
      expect(m.navigate).toHaveBeenCalledWith({
        to: "/auth/sign-in",
        replace: true,
      });
      expect(client.getQueryData(privateKey)).toEqual(["private task"]);
      return { data: { success: true }, error: null };
    });
    m.clear.mockImplementation(() => {
      expect(client.getQueryData(privateKey)).toEqual(["private task"]);
    });

    await createSignOut().mutateAsync();

    expect(m.getIdToken).not.toHaveBeenCalled();
    expect(m.clear).toHaveBeenCalledOnce();
    expect(client.getQueryData(privateKey)).toBeUndefined();
    expect(client.getMutationCache().getAll()).toHaveLength(0);
    expect(client.getQueryData(["config"])).toEqual({ public: true });
    expect(client.getQueryData(["instance-status"])).toBe("ready");
    expect(signOutState.isRedirecting).toBe(false);
    handleUnauthorized();
    expect(location.replace).toHaveBeenCalledTimes(1);
  });

  it("leaves the app before ending a local session and returns on failure", async () => {
    m.signOut.mockImplementation(async () => {
      expect(m.navigate).toHaveBeenCalledWith({
        to: "/auth/sign-in",
        replace: true,
      });
      expect(signOutState.isRedirecting).toBe(true);
      handleUnauthorized();
      return { error: { message: "Sign-out failed" } };
    });

    const signOut = createSignOut();
    await expect(signOut.mutateAsync()).rejects.toThrow("Sign-out failed");

    expect(location.replace).not.toHaveBeenCalled();
    expect(m.navigate).toHaveBeenLastCalledWith({
      href: "/dashboard",
      replace: true,
    });
    expect(signOutState.isRedirecting).toBe(false);
  });

  it("does not end the session when pending edits cannot be saved", async () => {
    m.drain.mockResolvedValue(false);

    const signOut = createSignOut("https://idp.example.test/logout");
    await expect(signOut.mutateAsync()).rejects.toThrow(
      "tasks:detail.editor.saveFailed",
    );

    expect(m.signOut).not.toHaveBeenCalled();
    expect(client.getQueryData(privateKey)).toEqual(["private task"]);
    expect(signOutState.isRedirecting).toBe(false);
    expect(m.resume).toHaveBeenCalledTimes(1);
  });
});
