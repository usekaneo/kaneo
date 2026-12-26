import { supportedLocales } from "@i18n/resources";
import { expect, it } from "vite-plus/test";
import { getLocaleLabel } from "./get-locale-label";

it("gives every supported locale a distinct label", () => {
  const labels = supportedLocales.map(getLocaleLabel);
  expect(new Set(labels).size).toBe(labels.length);
});
