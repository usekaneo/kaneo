import { expect, it } from "vite-plus/test";
import {
  describeHostCollisions,
  findHostCollisions,
} from "./css-collisions.js";

it("reports collisions once in order across grouped, compound and nested selectors", () => {
  const css = String.raw`@layer utilities {
    .hidden.sr-only > .flex, :where(.left-2\.5) .ktp-panel:hover {
      top: 0;
      .hidden { display: none }
      .\32 xl\:grid { display: grid }
    }
  }`;
  expect(findHostCollisions(css)).toEqual([
    ".hidden",
    ".sr-only",
    ".flex",
    String.raw`.left-2\.5`,
    String.raw`.\32 xl\:grid`,
  ]);
});

it("ignores prefixed utilities, namespaced classes and non-selector content", () => {
  const css = String.raw`/* .hidden */ @layer theme { :root { --spacing: .25rem } }
    @supports selector(.grid) {
      .gantt\:sm\:inline { display: inline }
      .gantt\:group-hover\:bg-primary:is(:where(.gantt\:group):hover *) { color: red }
    }
    .dark .ktp-row:hover[title=".flex"] { content: '.hidden' }`;
  expect(findHostCollisions(css)).toEqual([]);
});

it("flags arbitrary values only for unprefixed utilities", () => {
  const css = String.raw`.gantt\:bg-\[\#fafafa\] { color: red }
    .hover\:plugin-panel:hover { color: red }
    .hover\:bg-\[\#fafafa\]:hover { color: red }`;
  expect(findHostCollisions(css)).toEqual([
    String.raw`.hover\:bg-\[\#fafafa\]`,
  ]);
});

it("summarizes long reports and suggests a usable prefix for numeric IDs", () => {
  const selectors = [
    ".hidden",
    ".flex",
    ".p-2",
    ".text-sm",
    ".grid",
    ".block",
    ".relative",
  ];
  const message = describeHostCollisions("dist/web/index.css", selectors, "42");
  expect(message).toContain(selectors.slice(0, 5).join(", "));
  expect(message).toContain("and 2 more");
  expect(message).toContain("prefix(plugin)");
});
