import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { Editor } from "@tiptap/core";
import { EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { AttachmentCard } from "./attachment-card";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const url = "https://kaneo.test/api/asset/1";
const notSupported = "tasks:detail.editor.videoNotSupported";
let editor: Editor | null = null;

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "canPlayType").mockImplementation(
    (type) => (type === "video/x-msvideo" ? "" : "maybe"),
  );
});
afterEach(() => {
  cleanup();
  editor?.destroy();
  editor = null;
  vi.restoreAllMocks();
});

async function renderAttachment(filename: string, mimeType: string) {
  editor = new Editor({
    extensions: [StarterKit, AttachmentCard],
    content: `<p><kaneo-attachment url="${url}" filename="${filename}" mime-type="${mimeType}" size="10"></kaneo-attachment></p>`,
  });
  render(<EditorContent editor={editor} />);
  expect(await screen.findByRole("link", { name: /10 B/ })).toHaveAttribute(
    "href",
    url,
  );
}

it.each([
  ["demo.mp4", "video/mp4"],
  ["demo.webm", "video/webm"],
])("plays %s without loading it up front", async (filename, mimeType) => {
  await renderAttachment(filename, mimeType);

  const video = screen.getByLabelText(filename);
  expect(video).toHaveAttribute("src", url);
  expect(video).toHaveAttribute("controls");
  expect(video).toHaveAttribute("preload", "none");
});

it("explains that a format can't be played and keeps the download", async () => {
  await renderAttachment("demo.avi", "video/x-msvideo");

  expect(screen.getByRole("status")).toHaveTextContent(notSupported);
  expect(screen.queryByLabelText("demo.avi")).toBeNull();
});

it("replaces the player when the video fails to play", async () => {
  await renderAttachment("demo.mp4", "video/mp4");

  fireEvent.error(screen.getByLabelText("demo.mp4"));

  expect(screen.getByRole("status")).toHaveTextContent(notSupported);
  expect(screen.queryByLabelText("demo.mp4")).toBeNull();
  expect(screen.getByRole("link")).toHaveAttribute("href", url);
});

it("keeps other files as a plain card", async () => {
  await renderAttachment("spec.pdf", "application/pdf");

  expect(screen.queryByLabelText("spec.pdf")).toBeNull();
  expect(screen.queryByRole("status")).toBeNull();
});

it("shows the player again when the attachment changes to a playable video", async () => {
  await renderAttachment("demo.avi", "video/x-msvideo");

  act(() => {
    editor?.commands.command(({ tr }) => {
      tr.setNodeMarkup(1, undefined, {
        url: "https://kaneo.test/api/asset/2",
        filename: "demo.mp4",
        mimeType: "video/mp4",
        size: 10,
      });
      return true;
    });
  });

  expect(await screen.findByLabelText("demo.mp4")).toHaveAttribute(
    "src",
    "https://kaneo.test/api/asset/2",
  );
  expect(screen.queryByRole("status")).toBeNull();
});
