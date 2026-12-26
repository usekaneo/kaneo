import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { copyToClipboard } from "./copy-to-clipboard";

const originalExecCommand = document.execCommand;

afterEach(() => {
  document.execCommand = originalExecCommand;
  vi.unstubAllGlobals();
});

describe("copyToClipboard", () => {
  it("selects the text for copying on plain HTTP and removes it afterward", async () => {
    vi.stubGlobal("navigator", {});
    let selected: string | undefined;
    document.execCommand = vi.fn(() => {
      const area = document.querySelector("textarea");
      selected = area?.value.slice(area.selectionStart, area.selectionEnd);
      return true;
    });

    await expect(copyToClipboard("hello")).resolves.toBe(true);
    expect(document.execCommand).toHaveBeenCalledWith("copy");
    expect(selected).toBe("hello");
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("reports failure when permission is denied and the fallback fails", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("denied"));
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    document.execCommand = vi.fn(() => false);

    await expect(copyToClipboard("hello")).resolves.toBe(false);
    expect(writeText).toHaveBeenCalledWith("hello");
    expect(document.execCommand).toHaveBeenCalledWith("copy");
  });

  it("cleans up the scratch node when execCommand throws", async () => {
    vi.stubGlobal("navigator", {});
    document.execCommand = () => {
      throw new Error("copy operation failed");
    };

    await expect(copyToClipboard("hello")).resolves.toBe(false);
    expect(document.querySelector("textarea")).toBeNull();
  });
});
