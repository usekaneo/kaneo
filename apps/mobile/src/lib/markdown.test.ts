import { expect, it, vi } from "vite-plus/test";

import { toDisplayMarkdown } from "./markdown";

vi.mock("./session", () => ({ sessionStore: {} }));

it("shows a paired attachment card in a legacy description as one link", () => {
  const card = (name: string) =>
    `<kaneo-attachment url="/api/asset/a1" filename="${name}" size="3">\n</kaneo-attachment>`;
  expect(
    toDisplayMarkdown(
      `<p>See</p>\n\n${card("a.pdf")}\n\n${card("b.pdf")}`,
      "https://x.test",
    ),
  ).toBe(
    "See\n\n[a.pdf](https://x.test/api/asset/a1) [b.pdf](https://x.test/api/asset/a1)",
  );
});
