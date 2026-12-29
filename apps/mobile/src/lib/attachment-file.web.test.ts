import { afterEach, expect, it, vi } from "vite-plus/test";

import { clearAttachmentCache, deliverAttachment } from "./attachment-file.web";

afterEach(() => {
  clearAttachmentCache();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("downloads the authenticated bytes and releases the temporary browser URL", async () => {
  vi.useFakeTimers();
  const link = { href: "", download: "", click: vi.fn(), remove: vi.fn() };
  vi.stubGlobal("document", {
    createElement: () => link,
    body: { append: vi.fn() },
  });
  const create = vi
    .spyOn(URL, "createObjectURL")
    .mockReturnValue("blob:private");
  const revoke = vi.spyOn(URL, "revokeObjectURL");
  await deliverAttachment(new Response("contents"), "notes.md", () => true);
  const [blob] = create.mock.calls[0];
  expect(blob).toBeInstanceOf(Blob);
  expect(await (blob as Blob).text()).toBe("contents");
  expect(link.href).toBe("blob:private");
  expect(link.download).toBe("notes.md");
  expect(link.click).toHaveBeenCalledOnce();
  expect(link.remove).toHaveBeenCalledOnce();
  expect(revoke).not.toHaveBeenCalled();
  clearAttachmentCache();
  expect(revoke).toHaveBeenCalledWith("blob:private");
  vi.runAllTimers();
  expect(revoke).toHaveBeenCalledOnce();
});

it("discards a web download after the session changes", async () => {
  const create = vi.spyOn(URL, "createObjectURL");
  await deliverAttachment(new Response("contents"), "notes.md", () => false);
  expect(create).not.toHaveBeenCalled();
});
