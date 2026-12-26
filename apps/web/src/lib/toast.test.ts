import { afterEach, expect, it, vi } from "vite-plus/test";
import { toastManager } from "@/components/ui/toast";
import { toast } from "./toast";

afterEach(() => vi.restoreAllMocks());

it("reuses one toast for repeats and marks each repeat", () => {
  const add = vi.spyOn(toastManager, "add").mockReturnValue("");

  toast.success("Link copied");
  toast.success("Link copied");
  toast.error("Link copied");

  const [a, b, other] = add.mock.calls.map(([options]) => options);
  expect(a.id).toBe(b.id);
  expect(other.id).not.toBe(a.id);
  expect((b.data as { repeat: number }).repeat).toBeGreaterThan(
    (a.data as { repeat: number }).repeat,
  );
});
