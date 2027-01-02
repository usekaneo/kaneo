import { Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import type { SavedView } from "@/fetchers/saved-view";
import { useCreateSavedView } from "@/hooks/mutations/saved-view/use-create-saved-view";
import { sameViewConfig } from "@/lib/saved-views/same-view-config";
import { SavedViewList } from "./saved-view-list";
import { SavedViewNameForm } from "./saved-view-name-form";
import {
  type BoardViewState,
  useBoardViewConfig,
} from "./use-board-view-config";

type SavedViewsPanelProps = {
  board: BoardViewState;
  onOpened: () => void;
  onDelete: (view: SavedView) => void;
};

export function SavedViewsPanel({
  board,
  onOpened,
  onDelete,
}: SavedViewsPanelProps) {
  const { t } = useTranslation();
  const { current, resolve, apply, ready } = useBoardViewConfig(board);
  const create = useCreateSavedView(board.projectId);
  const [naming, setNaming] = useState(false);

  return (
    <div className="-mx-1 divide-y divide-border">
      <div className="px-1 py-1">
        <SavedViewList
          projectId={board.projectId}
          current={current}
          ready={ready}
          isActive={(config) => sameViewConfig(resolve(config), current)}
          onOpen={(config) => {
            apply(config);
            onOpened();
          }}
          onDelete={onDelete}
        />
      </div>
      <div className="px-1 py-1">
        {naming ? (
          <SavedViewNameForm
            pending={create.isPending}
            onCancel={() => setNaming(false)}
            onSubmit={(name) =>
              create.mutate(
                { name, config: current },
                { onSuccess: () => setNaming(false) },
              )
            }
          />
        ) : (
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start px-2 font-normal"
            onClick={() => setNaming(true)}
          >
            <Plus />
            {t("tasks:savedViews.saveCurrent")}
          </Button>
        )}
      </div>
    </div>
  );
}
