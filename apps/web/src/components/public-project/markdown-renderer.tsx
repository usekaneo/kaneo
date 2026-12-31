import { lazy, Suspense } from "react";
import { PlainTextDescription } from "./plain-text-description";

const CommentEditor = lazy(() =>
  import("@/components/activity/comment-editor").catch(() => {
    console.error("Failed to load the public task editor. Showing plain text.");
    return { default: PlainTextDescription };
  }),
);

type MarkdownRendererProps = {
  content: string;
};

export function MarkdownRenderer({ content }: MarkdownRendererProps) {
  if (!content.trim()) return null;

  return (
    <Suspense fallback={<PlainTextDescription value={content} />}>
      <CommentEditor
        value={content}
        readOnly
        showBubbleMenu={false}
        proseClassName="kaneo-tiptap-prose"
        contentClassName="kaneo-tiptap-content"
        className="[&_.kaneo-tiptap-content_.ProseMirror]:max-h-none [&_.kaneo-tiptap-content_.ProseMirror]:overflow-visible [&_.kaneo-tiptap-content_.ProseMirror]:px-0 [&_.kaneo-tiptap-content_.ProseMirror]:py-0"
      />
    </Suspense>
  );
}
