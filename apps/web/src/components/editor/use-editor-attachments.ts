import type { Editor } from "@tiptap/core";
import {
  type ChangeEvent,
  type RefObject,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { toast } from "@/lib/toast";
import { uploadTaskImage } from "@/lib/upload-task-image";
import { createAttachmentUploadQueue } from "./attachment-upload-queue";
import { insertUploadedAsset } from "./insert-uploaded-asset";

type Asset = Awaited<ReturnType<typeof uploadTaskImage>>;

type Options = {
  editorRef: RefObject<Editor | null>;
  taskId?: string;
  projectId?: string;
  surface: "description" | "comment";
  enabled: boolean;
  ensureTaskId?: () => Promise<string | null>;
  uploadAsset?: (file: File, signal: AbortSignal) => Promise<Asset>;
  loadingMessage: string;
  errorMessage: string;
  onStart?: () => void;
  onInserted: (asset: Asset, file: File) => void;
};

export function useEditorAttachments(options: Options) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const context = useRef(options);
  const [queue] = useState(createAttachmentUploadQueue<Asset>);
  const generation = useRef(0);
  const picker = useRef<{ taskId?: string; generation: number } | null>(null);
  const cancelUploads = useCallback(() => {
    generation.current += 1;
    queue.clear();
  }, [queue]);
  useLayoutEffect(() => cancelUploads, [cancelUploads]);
  useLayoutEffect(() => {
    const previous = context.current;
    if (
      previous.projectId !== options.projectId ||
      previous.surface !== options.surface ||
      previous.enabled !== options.enabled ||
      (previous.taskId && previous.taskId !== options.taskId)
    )
      cancelUploads();
    context.current = options;
  });

  const uploadFiles = useCallback(
    (files: File[]) => {
      const draft = context.current;
      if (!draft.enabled || files.length === 0) return;
      const { taskId, surface, errorMessage } = draft;
      const batch = generation.current;
      let destination = taskId;
      let preparing: Promise<string | null> | undefined;
      // Creating a task for an unsaved draft can give that same draft an ID.
      const isCurrent = () =>
        generation.current === batch &&
        (context.current.taskId === taskId ||
          (!taskId && context.current.taskId === destination));

      draft.onStart?.();
      for (const file of files) {
        queue.enqueue({
          async upload(signal) {
            if (!destination && !draft.uploadAsset) {
              preparing ??= draft.ensureTaskId?.();
              destination = (await preparing) ?? undefined;
              if (!destination || !isCurrent()) {
                throw new Error(
                  t("activity:comment.editor.uploadsOnlyOnSavedTasks"),
                );
              }
            }
            signal.throwIfAborted();
            const id = toast.loading(draft.loadingMessage);
            try {
              return await (draft.uploadAsset
                ? draft.uploadAsset(file, signal)
                : uploadTaskImage({
                    taskId: destination!,
                    surface,
                    file,
                    signal,
                  }));
            } finally {
              toast.dismiss(id);
            }
          },
          finish(result) {
            if (!isCurrent()) return;
            try {
              if (result.status === "rejected") throw result.reason;
              const editor = draft.editorRef.current;
              if (!editor || editor.isDestroyed) throw new Error(errorMessage);
              insertUploadedAsset(editor, result.value, errorMessage);
              draft.onInserted(result.value, file);
            } catch (error) {
              const message =
                error instanceof Error && error.name !== "AbortError"
                  ? error.message
                  : errorMessage;
              if (files.length > 1)
                toast.error(message, { description: file.name });
              else toast.error(message);
            }
          },
        });
      }
    },
    [queue, t],
  );

  const openFilePicker = useCallback(() => {
    if (!context.current.enabled) return;
    picker.current = {
      taskId: context.current.taskId,
      generation: generation.current,
    };
    inputRef.current?.click();
  }, []);

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    const target = picker.current;
    picker.current = null;
    if (
      target &&
      (target.generation !== generation.current ||
        target.taskId !== context.current.taskId)
    )
      return;
    void uploadFiles(files);
  }

  return { inputRef, onFileChange, openFilePicker, uploadFiles, cancelUploads };
}
