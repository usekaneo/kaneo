import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { parseLinkMetadata } from "../../../../../apps/api/src/plugins/github/utils/parse-link-metadata";

const context = { externalLinkId: "link-1", source: "issue_closed" };

afterEach(() => {
  vi.restoreAllMocks();
});

describe("parseLinkMetadata", () => {
  it("treats an absent value as no metadata", () => {
    expect(parseLinkMetadata(null, context)).toEqual({});
    expect(parseLinkMetadata(undefined, context)).toEqual({});
    expect(parseLinkMetadata("", context)).toEqual({});
  });

  it("recovers from a truncated row without logging private task text", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const row = '{"lastSync":{"description":"segredo do cliente"';

    expect(parseLinkMetadata(row, context)).toEqual({});
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.any(String), context);
    expect(JSON.stringify(warn.mock.calls)).not.toContain("segredo do cliente");
  });

  it("ignores a row that parses to something other than an object", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    // `JSON.parse` answers these without throwing, so they used to reach the
    // handlers typed as metadata. `null` is the one that bites: reading
    // `metadata.createdFrom` off it throws inside the webhook.
    expect(parseLinkMetadata("null", context)).toEqual({});
    expect(parseLinkMetadata('"kaneo"', context)).toEqual({});
    expect(parseLinkMetadata("42", context)).toEqual({});
    expect(parseLinkMetadata("true", context)).toEqual({});
    expect(parseLinkMetadata('["kaneo"]', context)).toEqual({});
    expect(warn).toHaveBeenCalledTimes(5);
  });
});
