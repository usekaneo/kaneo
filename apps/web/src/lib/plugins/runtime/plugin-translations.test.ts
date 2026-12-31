import { expect, it } from "vite-plus/test";
import { pluginNamespace, translationBundles } from "./plugin-translations";

it("keeps a plugin named common separate from the host catalog and other plugins", () => {
  expect(pluginNamespace("common")).not.toBe("common");
  expect(pluginNamespace("common")).not.toBe(pluginNamespace("other"));
});

it("expands language codes without overriding exact locales", () => {
  const en = { title: "Progress" };
  const deDE = { title: "Fortschritt" };
  const de = { title: "Fortschritt (de)" };

  const bundles = translationBundles(
    { en, "de-de": deDE, de, broken: "nope" } as never,
    ["en-US", "de-DE"],
  );
  expect(Object.fromEntries(bundles)).toEqual({
    en,
    "de-DE": deDE,
    de,
    "en-US": en,
  });
});
