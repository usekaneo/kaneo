import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";
import { getColumnIcon } from "./column";

it("renders a safe fallback for inherited column icon names", () => {
  expect(() =>
    renderToStaticMarkup(getColumnIcon("to-do", false, "__proto__")),
  ).not.toThrow();
});
