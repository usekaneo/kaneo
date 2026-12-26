import { describe, expect, it } from "vite-plus/test";
import { translations } from "./index.js";

type AppCatalog = {
  tasks?: {
    gantt?: Record<string, string>;
    filterBar?: Record<string, string>;
  };
};

const appCatalogs = Object.fromEntries(
  Object.entries(
    import.meta.glob<AppCatalog>(
      ["../../../../../i18n/*.json", "!../../../../../i18n/schema.json"],
      { eager: true, import: "default" },
    ),
  ).map(([path, catalog]) => [
    path.slice(path.lastIndexOf("/") + 1, -".json".length),
    catalog,
  ]),
);

const english: Record<string, unknown> = translations["en-US"];

function readAppGantt(locale: string): Record<string, string> {
  const tasks = appCatalogs[locale]?.tasks;
  return {
    ...tasks?.gantt,
    noMatches: tasks?.filterBar?.noMatches ?? "",
  };
}

describe("translations", () => {
  it("ships a Gantt bundle for every application locale", () => {
    const locales = Object.keys(appCatalogs);
    expect(locales).toContain("en-US");
    expect(Object.keys(translations)).toEqual(expect.arrayContaining(locales));
  });

  it.each(Object.entries(translations))(
    "%s keeps the task title and uses translations where the app provides them",
    (locale, messages) => {
      expect(messages.taskAriaLabel.match(/\{\{\w+\}\}/g)).toEqual([
        "{{title}}",
      ]);
      const localized: Record<string, unknown> = messages;
      const englishGantt = readAppGantt("en-US");
      for (const [key, text] of Object.entries(readAppGantt(locale))) {
        if (typeof english[key] !== "string" || text === englishGantt[key])
          continue;
        expect(localized[key], key).not.toBe(english[key]);
      }
    },
  );
});
