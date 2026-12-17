import { Loader2, Upload, UploadIcon } from "lucide-react";
import { type ChangeEvent, type DragEvent, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  isJsonFile,
  parseTasksImport,
} from "@/components/project/tasks-import-export/tasks-import-file";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/dialog";
import useImportTasks from "@/hooks/mutations/task/use-import-tasks";
import { HttpError } from "@/lib/http-error";
import { toast } from "@/lib/toast";

const EXAMPLE_FORMAT = `{
  "tasks": [
    {
      "title": "Task title",
      "description": "Description text",
      "status": "to-do",
      "priority": "low",
      "startDate": "2025-04-18T00:00:00.000Z",
      "dueDate": "2025-04-20T00:00:00.000Z",
      "userId": "user@example.com"
    }
  ]
}`;

type ImportTasksDialogProps = {
  projectId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function ImportTasksDialog({
  projectId,
  open,
  onOpenChange,
}: ImportTasksDialogProps) {
  const { t } = useTranslation();
  const importing = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { mutateAsync: importTasks, isPending } = useImportTasks();

  const importFile = async (file: File) => {
    if (importing.current) return;
    importing.current = true;
    let progress: string | undefined;
    let stage = "read";
    try {
      const content = await file.text();
      stage = "parse";
      const tasks = parseTasksImport(content);

      if (!tasks?.length) {
        toast.error(t("settings:tasksImportExport.invalidFormat"));
        return;
      }

      progress = toast.loading(t("settings:tasksImportExport.importing"));

      stage = "request";
      const result = await importTasks({ projectId, tasks });

      if (result.results.successful > 0) {
        onOpenChange(false);
        toast.success(
          t("settings:tasksImportExport.importSuccess", {
            count: result.results.successful,
          }),
          { icon: UploadIcon },
        );
      }

      if (result.results.failed > 0) {
        toast.error(
          t("settings:tasksImportExport.importPartialError", {
            count: result.results.failed,
          }),
        );
      }
    } catch (error) {
      // Parser messages and API validation errors can contain private task data.
      console.error("Task import failed", {
        stage,
        errorName: error instanceof Error ? error.name : "UnknownError",
        ...(error instanceof HttpError && {
          status: error.status,
          code: error.code,
        }),
      });
      toast.error(t("settings:tasksImportExport.importError"));
    } finally {
      if (progress) toast.dismiss(progress);
      importing.current = false;
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void importFile(file);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const file = event.dataTransfer.files[0];

    if (!file) {
      toast.error(t("settings:tasksImportExport.noFileDropped"));
      return;
    }

    if (!isJsonFile(file)) {
      toast.error(t("settings:tasksImportExport.notJsonFile"));
      return;
    }

    void importFile(file);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {t("settings:tasksImportExport.dialogTitle")}
          </DialogTitle>
          <DialogDescription>
            {t("settings:tasksImportExport.dialogDescription")}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel className="space-y-4">
          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">
              {t("settings:tasksImportExport.expectedFormat")}
            </p>
            <pre className="max-h-32 overflow-auto rounded-lg border border-border bg-muted/50 p-3 font-mono text-xs">
              {EXAMPLE_FORMAT}
            </pre>
          </div>
          <div
            className="flex flex-col items-center gap-3 rounded-lg border border-border bg-muted/30 px-6 py-8 text-center transition-colors hover:border-ring"
            onDrop={handleDrop}
            onDragOver={(event) => event.preventDefault()}
          >
            <Upload
              aria-hidden="true"
              className="size-5 text-muted-foreground"
            />
            <p className="text-xs text-muted-foreground">
              {t("settings:tasksImportExport.dropHint")}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={isPending}
            >
              {isPending ? <Loader2 className="animate-spin" /> : null}
              {t("settings:tasksImportExport.selectFile")}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>
        </DialogPanel>
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>
            {t("common:actions.cancel")}
          </DialogClose>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
