import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { SavedView, SavedViewConfig } from "@/fetchers/saved-view";
import { useUpdateSavedView } from "@/hooks/mutations/saved-view/use-update-saved-view";
import { useSavedViews } from "@/hooks/queries/saved-view/use-saved-views";
import { toast } from "@/lib/toast";
import { SavedViewNameForm } from "./saved-view-name-form";
import { SavedViewRow } from "./saved-view-row";

type SavedViewListProps = {
  projectId: string;
  current: SavedViewConfig;
  /** False until deleted records can be told apart from unloaded ones. */
  ready: boolean;
  isActive: (config: SavedViewConfig) => boolean;
  onOpen: (config: SavedViewConfig) => void;
  onDelete: (view: SavedView) => void;
};

export function SavedViewList({
  projectId,
  current,
  ready,
  isActive,
  onOpen,
  onDelete,
}: SavedViewListProps) {
  const { t } = useTranslation();
  const { data: views, isError, refetch } = useSavedViews(projectId);
  const update = useUpdateSavedView(projectId);
  const [renamingId, setRenamingId] = useState<string>();

  if (!views) {
    return isError ? (
      <p role="alert" className="px-2 py-1.5 text-destructive text-sm">
        {t("tasks:savedViews.loadError")}{" "}
        <button
          type="button"
          className="underline"
          onClick={() => void refetch()}
        >
          {t("common:error.tryAgain")}
        </button>
      </p>
    ) : (
      <div className="m-2 h-5 animate-pulse rounded bg-muted" />
    );
  }

  if (views.length === 0) {
    return (
      <p className="px-2 py-1.5 text-muted-foreground text-sm">
        {t("tasks:savedViews.empty")}
      </p>
    );
  }

  return (
    <ul className="flex max-h-72 flex-col overflow-y-auto">
      {views.map((view) =>
        view.id === renamingId ? (
          <li key={view.id}>
            <SavedViewNameForm
              initialName={view.name}
              pending={update.isPending}
              onCancel={() => setRenamingId(undefined)}
              onSubmit={(name) =>
                update.mutate(
                  { id: view.id, name },
                  { onSuccess: () => setRenamingId(undefined) },
                )
              }
            />
          </li>
        ) : (
          <SavedViewRow
            key={view.id}
            name={view.name}
            active={ready && isActive(view.config)}
            canOpen={ready}
            onOpen={() => onOpen(view.config)}
            onRename={() => setRenamingId(view.id)}
            onUpdate={() =>
              update.mutate(
                { id: view.id, config: current },
                {
                  onSuccess: () => toast.success(t("tasks:savedViews.updated")),
                },
              )
            }
            onDelete={() => onDelete(view)}
          />
        ),
      )}
    </ul>
  );
}
