import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useGetColumns } from "@/hooks/queries/column/use-get-columns";
import { getStatusDisplayLabel } from "@/lib/i18n/domain";
import { type SubtaskMoveRequest, useSubtaskMoveStore } from "./store";

/** Asks before subtasks follow their parent. Closing it leaves them alone. */
export function SubtaskMoveDialog() {
  const { t } = useTranslation();
  const request = useSubtaskMoveStore((state) => state.requests[0]);
  // Keep the text in place while the dialog fades out.
  const [shown, setShown] = useState<SubtaskMoveRequest>();
  useEffect(() => {
    if (request) setShown(request);
  }, [request]);
  const { parentId, subtasks = [], status = "" } = request ?? shown ?? {};
  const { data: columns } = useGetColumns(subtasks[0]?.projectId ?? "");
  const columnName = columns?.find((column) => column.slug === status)?.name;

  return (
    <AlertDialog
      open={request !== undefined}
      onOpenChange={(open) => {
        if (!open) request?.answer(false);
      }}
    >
      <AlertDialogContent
        // The moved card was mounted again in its new column, so the browser
        // cannot return focus to it.
        finalFocus={() =>
          document.querySelector<HTMLElement>(`[data-task-id="${parentId}"]`) ??
          true
        }
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{t("tasks:subtasks.moveTitle")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("tasks:subtasks.moveDescription", {
              status: getStatusDisplayLabel(status, columnName),
            })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="mx-6 mb-4 max-h-48 list-disc space-y-1 overflow-y-auto ps-4 text-sm">
          {subtasks.map((subtask) => (
            <li key={subtask.id} className="break-words">
              {subtask.title}
            </li>
          ))}
        </ul>
        <AlertDialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => request?.answer(false)}
          >
            {t("tasks:subtasks.moveKeep")}
          </Button>
          <Button type="button" size="sm" onClick={() => request?.answer(true)}>
            {t("tasks:subtasks.moveConfirm")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
