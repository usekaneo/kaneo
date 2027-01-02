import { ChevronRight, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ProjectProgress } from "@/components/project-progress";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/menu";
import { SidebarMenu } from "@/components/ui/sidebar";
import type { ProjectGroup } from "@/types/project-group";

type NavProjectGroupSectionProps = {
  group: ProjectGroup;
  canUpdate: boolean;
  canDelete: boolean;
  isMobile: boolean;
  onRename: (group: ProjectGroup) => void;
  onDelete: (group: ProjectGroup) => void;
  children: ReactNode;
};

// A collapsible sidebar section holding one group's projects, headed by the
// group name and its combined progress.
export function NavProjectGroupSection({
  group,
  canUpdate,
  canDelete,
  isMobile,
  onRename,
  onDelete,
  children,
}: NavProjectGroupSectionProps) {
  const { t } = useTranslation();
  const percentage = group.statistics.completionPercentage;

  return (
    <Collapsible defaultOpen>
      <div className="group/project-group relative flex items-center">
        <CollapsibleTrigger className="flex h-7 min-w-0 flex-1 items-center gap-1 rounded-md pr-2 pl-1.5 text-left text-sidebar-foreground/70 text-xs font-medium outline-hidden ring-sidebar-ring transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 data-panel-open:[&_.group-chevron]:rotate-90">
          <ChevronRight className="group-chevron size-3.5 shrink-0 transition-transform duration-200" />
          <span className="min-w-0 flex-1 truncate">{group.name}</span>
          <span className="text-[11px] text-sidebar-foreground/50 tabular-nums">
            {percentage}%
          </span>
          {/* Lines up with the row rings; gives way to the group menu on hover. */}
          <ProjectProgress
            percentage={percentage}
            className="text-muted-foreground max-md:hidden group-focus-within/project-group:opacity-0 group-hover/project-group:opacity-0 group-has-data-popup-open/project-group:opacity-0"
          />
        </CollapsibleTrigger>
        {(canUpdate || canDelete) && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  className="absolute top-0.5 right-1 flex size-6 items-center justify-center rounded-md p-0 text-sidebar-foreground/70 outline-hidden ring-sidebar-ring transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:opacity-100 data-popup-open:bg-sidebar-accent data-popup-open:opacity-100 md:opacity-0 md:group-focus-within/project-group:opacity-100 md:group-hover/project-group:opacity-100 [&>svg]:size-4"
                />
              }
            >
              <MoreHorizontal />
              <span className="sr-only">
                {t("navigation:projectGroups.more")}
              </span>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              className="min-w-44 rounded-lg"
              side={isMobile ? "bottom" : "right"}
              align={isMobile ? "end" : "start"}
            >
              {canUpdate && (
                <DropdownMenuItem
                  className="h-7 cursor-pointer items-start text-sm"
                  onClick={() => onRename(group)}
                >
                  <Pencil className="text-muted-foreground" />
                  <span>{t("navigation:projectGroups.renameGroup")}</span>
                </DropdownMenuItem>
              )}
              {canDelete && (
                <>
                  {canUpdate && <DropdownMenuSeparator />}
                  <DropdownMenuItem
                    className="h-7 cursor-pointer items-start text-destructive text-sm"
                    onClick={() => onDelete(group)}
                  >
                    <Trash2 className="text-destructive" />
                    <span>{t("navigation:projectGroups.deleteGroup")}</span>
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <CollapsiblePanel>
        <SidebarMenu className="gap-0.5 pt-0.5 pl-2">{children}</SidebarMenu>
      </CollapsiblePanel>
    </Collapsible>
  );
}
