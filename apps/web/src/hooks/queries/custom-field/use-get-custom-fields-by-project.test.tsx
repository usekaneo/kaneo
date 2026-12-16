import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import useGetCustomFieldsByProject from "./use-get-custom-fields-by-project";

const getFields = vi.hoisted(() => vi.fn());

vi.mock("@/fetchers/custom-field/get-custom-fields-by-project", () => ({
  default: getFields,
}));

afterEach(cleanup);

function renderFields() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(
    () => useGetCustomFieldsByProject("project-1"),
    { wrapper },
  );
  return { client, result };
}

it("returns the project's custom fields", async () => {
  getFields.mockResolvedValue([{ id: "size", name: "Size" }]);

  const { result } = renderFields();

  await waitFor(() =>
    expect(result.current.data).toEqual([{ id: "size", name: "Size" }]),
  );
});

it("returns an empty list when the response is not a list", async () => {
  getFields.mockResolvedValue({});

  const { client, result } = renderFields();

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(result.current.data).toEqual([]);
  // The create and update mutations read the cached list directly.
  expect(client.getQueryData(["custom-fields", "project-1"])).toEqual([]);
});
