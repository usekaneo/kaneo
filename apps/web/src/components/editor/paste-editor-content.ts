import type { EditorView } from "@tiptap/pm/view";
import {
  extractIssueKeyFromUrl,
  extractTaskIdFromUrl,
  isYouTubeUrl,
  normalizeUrl,
} from "@/lib/editor-url-utils";
import { pasteMarkdown } from "@/lib/paste-markdown";

export function pasteEditorContent(
  view: EditorView,
  event: ClipboardEvent,
  upload: (files: File[]) => void,
  offerEmbed: (url: string, from: number) => void,
): boolean {
  const files = Array.from(event.clipboardData?.files ?? []);
  if (files.length) {
    event.preventDefault();
    upload(files);
    return true;
  }

  const plainText = event.clipboardData?.getData("text/plain") || "";
  if (pasteMarkdown(view, event)) return true;

  const pastedText = plainText.trim();
  if (!pastedText || /\s/.test(pastedText)) return false;

  const url = normalizeUrl(pastedText);
  if (!url) return false;

  const issueKey = extractIssueKeyFromUrl(url);
  const taskIdFromUrl = extractTaskIdFromUrl(url);
  if (issueKey || taskIdFromUrl) {
    event.preventDefault();
    view.dispatch(
      view.state.tr.replaceSelectionWith(
        view.state.schema.nodes.kaneoIssueLink.create({
          url,
          issueKey: issueKey || "",
          taskId: taskIdFromUrl || "",
        }),
      ),
    );
    return true;
  }

  if (!isYouTubeUrl(url)) return false;

  event.preventDefault();
  const { from } = view.state.selection;
  const linkMark = view.state.schema.marks.link?.create({ href: url });
  const linkText = view.state.schema.text(url, linkMark ? [linkMark] : []);
  view.dispatch(
    view.state.tr.replaceSelectionWith(linkText, false).scrollIntoView(),
  );
  offerEmbed(url, from);
  return true;
}
