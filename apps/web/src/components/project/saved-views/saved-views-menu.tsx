import { Bookmark } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { SavedView } from "@/fetchers/saved-view";
import { DeleteSavedViewDialog } from "./delete-saved-view-dialog";
import { SavedViewsPanel } from "./saved-views-panel";
import type { BoardViewState } from "./use-board-view-config";

export function SavedViewsMenu(board: BoardViewState) {
  const { t } = useTranslation();
  const label = t("tasks:savedViews.title");
  const [open, setOpen] = useState(false);
  // Kept after closing so the dialog does not change while it fades out.
  const [deleting, setDeleting] = useState<SavedView>();
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <Tooltip>
          <TooltipTrigger
            render={
              <PopoverTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={label}
                    className="data-popup-open:bg-accent"
                  />
                }
              />
            }
          >
            <Bookmark />
          </TooltipTrigger>
          <TooltipContent>{label}</TooltipContent>
        </Tooltip>
        <PopoverContent align="end" className="w-72">
          <PopoverTitle className="sr-only">{label}</PopoverTitle>
          <SavedViewsPanel
            board={board}
            onOpened={() => setOpen(false)}
            onDelete={(view) => {
              setOpen(false);
              setDeleting(view);
              setConfirming(true);
            }}
          />
        </PopoverContent>
      </Popover>
      {deleting && (
        <DeleteSavedViewDialog
          projectId={board.projectId}
          view={deleting}
          open={confirming}
          onClose={() => setConfirming(false)}
        />
      )}
    </>
  );
}
