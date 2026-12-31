import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { sendAdminTestEmail } from "@/fetchers/admin/send-admin-test-email";
import useSendAdminTestEmail from "./use-send-admin-test-email";

vi.mock("@/components/providers/auth-provider/hooks/use-auth", () => ({
  default: () => ({ user: null }),
}));
vi.mock("@/fetchers/admin/send-admin-test-email", () => ({
  sendAdminTestEmail: vi.fn(),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/lib/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

afterEach(cleanup);

const auditKey = ["admin", "audit-log", "admin-id", "email", 0];

it("refreshes the saved audit page only after a failed test email succeeds on retry", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { refetchOnMount: false } },
  });
  const reloadAudit = vi.fn().mockResolvedValue({
    entries: [{ id: "sent" }],
    total: 1,
  });
  client.setQueryDefaults(auditKey, { queryFn: reloadAudit });
  client.setQueryData(auditKey, { entries: [], total: 0 });
  const { result } = renderHook(useSendAdminTestEmail, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  vi.mocked(sendAdminTestEmail)
    .mockRejectedValueOnce(new Error("Send failed"))
    .mockResolvedValueOnce({ sent: true, to: "admin@example.test" });
  await act(async () => {
    await expect(result.current.mutateAsync()).rejects.toThrow("Send failed");
  });
  expect(client.getQueryState(auditKey)?.isInvalidated).toBe(false);
  expect(reloadAudit).not.toHaveBeenCalled();

  await act(async () => {
    await result.current.mutateAsync();
  });
  await waitFor(() =>
    expect(client.getQueryData(auditKey)).toEqual({
      entries: [{ id: "sent" }],
      total: 1,
    }),
  );
  client.clear();
});
