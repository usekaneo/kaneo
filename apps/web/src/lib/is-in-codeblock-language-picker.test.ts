import { expect, it } from "vite-plus/test";
import { isInCodeBlockLanguagePicker } from "./is-in-codeblock-language-picker";

it("handles mouseleave into a text node without calling closest on it", () => {
  expect(isInCodeBlockLanguagePicker(document.createTextNode("x"))).toBe(false);
});

it("recognizes only targets within the language picker", () => {
  const picker = document.createElement("div");
  picker.className = "kaneo-codeblock-language";
  const child = document.createElement("span");
  picker.appendChild(child);

  expect(isInCodeBlockLanguagePicker(child)).toBe(true);
  expect(isInCodeBlockLanguagePicker(document.body)).toBe(false);
});
