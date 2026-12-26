import { describe, expect, it } from "vite-plus/test";
import {
  resolveSupportedLocale,
  SUPPORTED_LOCALES,
} from "../../../apps/api/src/utils/supported-locales";
import { supportedLocales } from "../../../i18n/resources";

describe("SUPPORTED_LOCALES", () => {
  it("matches the locales the web app ships, in the same order", () => {
    expect(SUPPORTED_LOCALES).toEqual(supportedLocales);
  });
});

describe("resolveSupportedLocale", () => {
  it.each([
    ["DE_de", "de-DE"],
    [" fr-CA ", "fr-FR"],
    ["zh-TW", "zh-TW"],
    ["zh", "zh-CN"],
    ["zh_Hant", "zh-TW"],
    ["zh-HK", "zh-TW"],
    ["zh-Hans-HK", "zh-CN"],
  ])("resolves %o to %o", (value, expected) => {
    expect(resolveSupportedLocale(value)).toBe(expected);
  });

  it.each(["sv-SE", "  ", null, ["de"]])(
    "has no supported locale for %o",
    (value) => {
      expect(resolveSupportedLocale(value)).toBeNull();
    },
  );
});
