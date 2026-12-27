import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

afterEach(() => {
  cleanup();
  vi.doUnmock("@/components/activity/comment-editor");
  vi.resetModules();
});

it("does not load the editor for an empty public description", async () => {
  const load = vi.fn(() => ({ default: () => null }));
  vi.doMock("@/components/activity/comment-editor", load);
  const { MarkdownRenderer } = await import("./markdown-renderer");

  const view = render(<MarkdownRenderer content="" />);
  view.rerender(<MarkdownRenderer content={"  \n\t"} />);
  await vi.dynamicImportSettled();

  expect(view.container).toBeEmptyDOMElement();
  expect(load).not.toHaveBeenCalled();
});

it("keeps the current text visible until the read-only editor loads", async () => {
  const editor = vi.fn(({ value }: { value: string }) => (
    <strong>{value}</strong>
  ));
  vi.doMock("@/components/activity/comment-editor", () => ({
    default: editor,
  }));
  const { MarkdownRenderer } = await import("./markdown-renderer");

  const view = render(<MarkdownRenderer content="First task" />);
  expect(screen.getByText("First task")).toBeVisible();
  view.rerender(<MarkdownRenderer content="**Next task**" />);
  expect(screen.queryByText("First task")).toBeNull();
  expect(screen.getByText("**Next task**")).toBeVisible();
  expect(editor).not.toHaveBeenCalled();

  expect(
    await screen.findByText("**Next task**", { selector: "strong" }),
  ).toBeVisible();
  expect(editor.mock.calls.at(-1)?.[0]).toMatchObject({
    value: "**Next task**",
    readOnly: true,
    showBubbleMenu: false,
  });
});

it("preserves the full description as inert text if the chunk fails", async () => {
  vi.doMock("@/components/activity/comment-editor", () => {
    throw new Error("Editor unavailable");
  });
  const { MarkdownRenderer } = await import("./markdown-renderer");
  const content = '  **Note**\n<img src="/tracker"> <a href="/">Link</a> 💡';
  const view = render(<MarkdownRenderer content={content} />);

  await act(async () => vi.dynamicImportSettled());
  const description = screen.getByRole("region", {
    name: "activity:comment.editor.ariaCommentContent",
  });
  expect(description.textContent).toBe(content);
  expect(description.querySelector("img, a")).toBeNull();

  view.rerender(<MarkdownRenderer content="Another task" />);
  expect(screen.getByText("Another task")).toBeVisible();
  expect(view.container.textContent).not.toContain("Note");
});
