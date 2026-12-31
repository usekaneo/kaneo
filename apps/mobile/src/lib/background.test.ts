import { beforeEach, expect, it, vi } from "vite-plus/test";
import { setBackgroundChecks } from "./background";

const native = vi.hoisted(() => ({
  platform: { OS: "android" },
  check: vi.fn<() => Promise<string>>(),
  account: vi.fn(),
  previous: vi.fn(),
  notifications: vi.fn(),
  post: vi.fn(),
  registered: vi.fn(),
  register: vi.fn(),
  unregister: vi.fn(),
  channel: vi.fn(),
  permission: vi.fn(),
  request: vi.fn(),
  remember: vi.fn(),
  clear: vi.fn(),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: native.previous,
    setItem: native.remember,
    removeItem: native.clear,
  },
}));
vi.mock("expo-background-task", () => ({
  BackgroundTaskResult: { Success: "success", Failed: "failed" },
  registerTaskAsync: native.register,
  unregisterTaskAsync: native.unregister,
}));
vi.mock("expo-notifications", () => ({
  AndroidImportance: { DEFAULT: 3 },
  setNotificationChannelAsync: native.channel,
  getPermissionsAsync: native.permission,
  requestPermissionsAsync: native.request,
  scheduleNotificationAsync: native.post,
}));
vi.mock("expo-task-manager", () => ({
  defineTask: (_name: string, run: () => Promise<string>) =>
    native.check.mockImplementation(run),
  isTaskRegisteredAsync: native.registered,
}));
vi.mock("react-native", () => ({
  Platform: native.platform,
  AppState: { currentState: "background" },
}));
vi.mock("./session", () => ({ sessionStore: { get: native.account } }));
vi.mock("./api/endpoints", () => ({
  api: { notifications: native.notifications },
}));

beforeEach(() => {
  vi.clearAllMocks();
  native.platform.OS = "android";
  native.account.mockReturnValue({ ready: true, session: { token: "first" } });
  native.registered.mockResolvedValue(false);
  native.permission.mockResolvedValue({ granted: false });
  native.request.mockResolvedValue({ granted: false });
});

it("keeps an existing iOS registration without a channel or prompt", async () => {
  native.platform.OS = "ios";
  native.registered.mockResolvedValue(true);
  native.permission.mockResolvedValue({ granted: true });
  await setBackgroundChecks(true);
  expect(native.channel).not.toHaveBeenCalled();
  expect(native.request).not.toHaveBeenCalled();
  expect(native.register).not.toHaveBeenCalled();
  expect(native.unregister).not.toHaveBeenCalled();
});

it("does not restore the old account's timestamp after signing out during delivery", async () => {
  native.previous.mockResolvedValueOnce("1");
  native.notifications.mockResolvedValueOnce([
    { type: "task_comment", createdAt: "2026-03-01" },
    { type: "task_comment", createdAt: "2026-03-02" },
  ]);
  native.post.mockImplementationOnce(async () => {
    native.account.mockReturnValue({ ready: true, session: null });
  });
  expect(await native.check()).toBe("success");
  expect(native.post).toHaveBeenCalledOnce();
  expect(native.remember).not.toHaveBeenCalled();
});

it("remembers the newest timestamp on first run without replaying the backlog", async () => {
  const newest = "2026-03-03T00:00:00Z";
  native.notifications.mockResolvedValueOnce([
    { type: "task_comment", createdAt: newest, isRead: true },
    { type: "task_comment", createdAt: "2026-03-01T00:00:00Z" },
  ]);
  expect(await native.check()).toBe("success");
  expect(native.post).not.toHaveBeenCalled();
  expect(native.remember).toHaveBeenCalledWith(
    "kaneo.notifications.since",
    String(Date.parse(newest)),
  );
});

it("does not start polling if notification permission was denied", async () => {
  await setBackgroundChecks(true);
  expect(native.register).not.toHaveBeenCalled();
  expect(native.remember).not.toHaveBeenCalled();
});

it("unregisters an existing task after permission is revoked", async () => {
  native.registered.mockResolvedValue(true);
  await setBackgroundChecks(true);
  expect(native.unregister).toHaveBeenCalledWith("kaneo-notifications");
  expect(native.clear).toHaveBeenCalledWith("kaneo.notifications.since");
});

it("sets the Android channel before asking for permission and registering", async () => {
  native.request.mockResolvedValue({ granted: true });
  await setBackgroundChecks(true);
  expect(native.channel).toHaveBeenCalledBefore(native.request);
  expect(native.request).toHaveBeenCalledBefore(native.register);
  expect(native.register).toHaveBeenCalledWith("kaneo-notifications", {
    minimumInterval: 15,
  });
});

it("does not ask for permission when disabling checks", async () => {
  native.registered.mockResolvedValue(true);
  await setBackgroundChecks(false);
  expect(native.permission).not.toHaveBeenCalled();
  expect(native.request).not.toHaveBeenCalled();
  expect(native.unregister).toHaveBeenCalledOnce();
});

it("ignores a permission result after the user signs out or opts out", async () => {
  let active = true;
  native.request.mockImplementationOnce(async () => {
    active = false;
    return { granted: true };
  });
  await setBackgroundChecks(true, () => active);
  expect(native.register).not.toHaveBeenCalled();
});
