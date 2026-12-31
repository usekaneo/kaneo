import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import {
  createBillingCheckout,
  createBillingPortal,
} from "@/fetchers/billing/create-checkout";
import { toast } from "@/lib/toast";
import { useCreateCheckout, useOpenBillingPortal } from "./use-billing-actions";

vi.mock("@/fetchers/billing/create-checkout", () => ({
  createBillingCheckout: vi.fn(),
  createBillingPortal: vi.fn(),
}));
vi.mock("@/lib/toast", () => ({ toast: { error: vi.fn() } }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const client = new QueryClient();
const plan = { plan: "team", interval: "annual" } as const;

function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

afterEach(() => {
  cleanup();
  client.clear();
  vi.resetAllMocks();
});

it("shows checkout and portal failures through the app toast provider", async () => {
  vi.mocked(createBillingCheckout).mockRejectedValue(
    new Error("Checkout unavailable"),
  );
  vi.mocked(createBillingPortal).mockRejectedValue(
    new Error("Portal unavailable"),
  );
  const { result } = renderHook(
    () => ({
      checkout: useCreateCheckout("workspace"),
      portal: useOpenBillingPortal("workspace"),
    }),
    { wrapper },
  );
  await act(async () => {
    await expect(result.current.checkout.mutateAsync(plan)).rejects.toThrow(
      "Checkout unavailable",
    );
    await expect(result.current.portal.mutateAsync()).rejects.toThrow(
      "Portal unavailable",
    );
  });
  expect(toast.error).toHaveBeenCalledWith("Checkout unavailable");
  expect(toast.error).toHaveBeenCalledWith("Portal unavailable");
});

it("does not start a billing request without an active workspace", async () => {
  const { result } = renderHook(
    () => ({
      checkout: useCreateCheckout(undefined),
      portal: useOpenBillingPortal(undefined),
    }),
    { wrapper },
  );
  await act(async () => {
    await expect(result.current.checkout.mutateAsync(plan)).rejects.toThrow();
    await expect(result.current.portal.mutateAsync()).rejects.toThrow();
  });
  expect(createBillingCheckout).not.toHaveBeenCalled();
  expect(createBillingPortal).not.toHaveBeenCalled();
  expect(toast.error).toHaveBeenCalledWith("settings:billing.openFailed");
});
