import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { useTaskCustomFields } from "./use-task-custom-fields";

const mutateAsync = vi.fn();
const toastError = vi.fn();
const field = {
  id: "customer",
  projectId: "project-1",
  name: "Customer",
  type: "text" as const,
  required: false,
  defaultValue: null,
  options: null,
  hiddenOptions: [],
  position: 0,
  createdAt: "",
  updatedAt: "",
};
const stored = [{ fieldId: "customer", value: "Acme" }];
const valuesQuery = { data: stored, isSuccess: true, fetchStatus: "fetching" };

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock(
  "@/hooks/queries/custom-field/use-get-custom-fields-by-project",
  () => ({
    default: () => ({ data: [field] }),
  }),
);
vi.mock(
  "@/hooks/queries/custom-field/use-get-custom-field-values-by-task",
  () => ({ default: () => valuesQuery }),
);
vi.mock("@/hooks/mutations/custom-field/use-set-custom-field-value", () => ({
  default: () => ({ mutateAsync }),
}));
vi.mock("@/hooks/use-workspace-permission", () => ({
  useWorkspacePermission: () => ({ canUpdateTasks: () => true }),
}));
vi.mock("@/lib/toast", () => ({
  toast: { error: (...args: unknown[]) => toastError(...args) },
}));

afterEach(() => {
  valuesQuery.data = stored;
  valuesQuery.fetchStatus = "fetching";
  vi.resetAllMocks();
});

describe("useTaskCustomFields", () => {
  it("accepts a newer remote value even when the local save was never read back", async () => {
    mutateAsync.mockResolvedValue({});
    const { result, rerender } = renderHook(() =>
      useTaskCustomFields("task-1", "project-1"),
    );
    await act(async () => {
      await result.current.save(field, "Local");
    });
    expect(result.current.values.customer).toBe("Local");
    valuesQuery.data = [{ fieldId: "customer", value: "Other tab" }];
    valuesQuery.fetchStatus = "idle";
    rerender();
    expect(result.current.values.customer).toBe("Other tab");
  });

  it("keeps the newer edit when a previous save fails", async () => {
    let reject!: (error: Error) => void;
    mutateAsync
      .mockReturnValueOnce(
        new Promise((_, fail) => {
          reject = fail;
        }),
      )
      .mockResolvedValueOnce({});
    const { result } = renderHook(() =>
      useTaskCustomFields("task-1", "project-1"),
    );
    let first!: Promise<void>;
    act(() => {
      first = result.current.save(field, "First");
    });
    await act(async () => {
      await result.current.save(field, "Latest");
      reject(new Error("First save failed"));
      await first;
    });
    expect(result.current.values.customer).toBe("Latest");
  });

  it("matches the trimmed value persisted by the API", async () => {
    const { result } = renderHook(() =>
      useTaskCustomFields("task-1", "project-1"),
    );
    await act(async () => {
      await result.current.save(field, "  Updated  ");
    });
    expect(result.current.values.customer).toBe("Updated");
  });

  it("keeps an unsaved draft visible through an unrelated refresh", async () => {
    let finish: () => void = () => {};
    mutateAsync.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    const { result, rerender } = renderHook(() =>
      useTaskCustomFields("task-1", "project-1"),
    );
    act(() => {
      void result.current.save(result.current.fields[0], "Globex");
    });
    expect(result.current.values.customer).toBe("Globex");
    expect(mutateAsync).toHaveBeenCalledWith({
      fieldId: "customer",
      value: "Globex",
    });
    valuesQuery.data = [{ fieldId: "customer", value: "Other tab" }];
    valuesQuery.fetchStatus = "idle";
    rerender();
    expect(result.current.values.customer).toBe("Globex");
    await act(async () => finish());
  });

  it("rolls back and reports when the save fails", async () => {
    mutateAsync.mockRejectedValue(new Error("This custom field is required"));
    const { result } = renderHook(() =>
      useTaskCustomFields("task-1", "project-1"),
    );
    await act(async () => {
      await result.current.save(result.current.fields[0], "");
    });
    expect(result.current.values.customer).toBe("Acme");
    expect(toastError).toHaveBeenCalledWith("This custom field is required");
  });
});
