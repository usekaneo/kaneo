import type { Editor } from "@tiptap/core";
import {
  type ChangeEvent,
  type RefObject,
  useCallback,
  useLayoutEffect,
  useRef,
} from "react";
import { useTranslation } from "react-i18next";
import { toast } from "@/lib/toast";
import { uploadTaskImage } from "@/lib/upload-task-image";
import { insertUploadedAsset } from "./insert-uploaded-asset";

type Asset = Awaited<ReturnType<typeof uploadTaskImage>>;
const MAX_PARALLEL_UPLOADS = 4;

type Options = {
  editorRef: RefObject<Editor | null>;
  taskId?: string;
  projectId?: string;
  surface: "description" | "comment";
  enabled: boolean;
  ensureTaskId?: () => Promise<string | null>;
  uploadAsset?: (file: File) => Promise<Asset>;
  loadingMessage: string;
  errorMessage: string;
  onStart?: () => void;
  onInserted: (asset: Asset, file: File) => void;
};

export function useEditorAttachments(options: Options) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const context = useRef(options);
  const generation = useRef(0);
  const picker = useRef<{ taskId?: string; generation: number } | null>(null);
  const cancelUploads = useCallback(() => {
    generation.current += 1;
  }, []);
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
    async (files: File[]) => {
      const draft = context.current;
      if (!draft.enabled || files.length === 0) return;
      const { taskId, surface, errorMessage } = draft;
      const batch = generation.current;
      let destination = taskId;
      // Creating a task for an unsaved draft can give that same draft an ID.
      const isCurrent = () =>
        generation.current === batch &&
        (context.current.taskId === taskId ||
          (!taskId && context.current.taskId === destination));

      if (!destination && !draft.uploadAsset) {
        try {
          destination = (await draft.ensureTaskId?.()) ?? undefined;
        } catch {
          if (isCurrent()) toast.error(errorMessage);
          return;
        }
        if (!isCurrent()) return;
        if (!destination) {
          toast.error(t("activity:comment.editor.uploadsOnlyOnSavedTasks"));
          return;
        }
      }

      draft.onStart?.();
      const upload = async (file: File) => {
        const id = toast.loading(draft.loadingMessage);
        try {
          return await (draft.uploadAsset
            ? draft.uploadAsset(file)
            : uploadTaskImage({ taskId: destination!, surface, file }));
        } finally {
          toast.dismiss(id);
        }
      };
      // Limit concurrent requests while preserving the original file order.
      const results: PromiseSettledResult<Asset>[] = [];
      for (let i = 0; i < files.length; i += MAX_PARALLEL_UPLOADS) {
        const group = files.slice(i, i + MAX_PARALLEL_UPLOADS);
        results.push(...(await Promise.allSettled(group.map(upload))));
        if (!isCurrent()) return;
      }
      const editor = draft.editorRef.current;
      if (!editor || editor.isDestroyed) {
        toast.error(errorMessage);
        return;
      }
      for (const [index, result] of results.entries()) {
        const file = files[index];
        try {
          if (result.status === "rejected") throw result.reason;
          insertUploadedAsset(editor, result.value, errorMessage);
          draft.onInserted(result.value, file);
        } catch (error) {
          const message = error instanceof Error ? error.message : errorMessage;
          if (files.length > 1)
            toast.error(message, { description: file.name });
          else toast.error(message);
        }
      }
    },
    [t],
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
