import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vite-plus/test";
import type { NotificationPreferences } from "@/fetchers/notification-preferences/get-notification-preferences";
import updatePreferences from "@/fetchers/notification-preferences/update-notification-preferences";
import { toast } from "@/lib/toast";
import { useEventPreferencesAutosave } from "./use-event-preferences-autosave";

vi.mock(
  "@/fetchers/notification-preferences/update-notification-preferences",
  () => ({ default: vi.fn() }),
);
vi.mock("@/lib/toast", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

it("saves a lead time and rapid off/on clicks in order, even on a server that replaces preferences", async () => {
  const client = new QueryClient();
  let saved = {
    dueDateReminderEnabled: true,
    dueDateReminderLeadTimeMinutes: 1440,
  } as NotificationPreferences;
  let release!: () => void;
  const firstWrite = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.mocked(updatePreferences).mockImplementation(async (patch) => {
    const snapshot = { ...saved, ...patch };
    if (patch.dueDateReminderEnabled === false) await firstWrite;
    saved = snapshot;
    return saved;
  });

  const { result, unmount } = renderHook(
    () => useEventPreferencesAutosave(saved),
    {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  act(() => result.current.setLeadTime({ amount: 2, unit: "days" }));
  await act(async () => {
    result.current.setSwitch("dueDateReminderEnabled", false);
    result.current.setSwitch("dueDateReminderEnabled", true);
  });
  const started = vi.mocked(updatePreferences).mock.calls.length;
  release();
  await waitFor(() => expect(client.isMutating()).toBe(0));
  expect(started).toBe(1);
  expect(toast.success).not.toHaveBeenCalled();
  expect(saved).toMatchObject({
    dueDateReminderEnabled: true,
    dueDateReminderLeadTimeMinutes: 2880,
  });
  expect(client.getQueryData(["notification-preferences"])).toEqual(saved);
  unmount();
  client.clear();
});
