import { useTranslation } from "react-i18next";
import { PluginIcon } from "@/components/plugins/plugin-icon";
import { pluginLayoutId } from "@/lib/plugins/plugin-layout-id";
import { useProjectPluginViews } from "@/lib/plugins/runtime/use-project-plugin-views";
import { LayoutButtons, type LayoutOption } from "./layout-buttons";
import {
  type ProjectRoute,
  type ProjectView,
  TASK_LAYOUTS,
} from "./project-views";
import { useGoToProjectView } from "./use-go-to-project-view";

type LayoutSwitchProps = {
  workspaceId: string;
  projectId: string;
  currentRoute: ProjectRoute;
  currentView: ProjectView;
};

export function LayoutSwitch({
  workspaceId,
  projectId,
  currentRoute,
  currentView,
}: LayoutSwitchProps) {
  const { t } = useTranslation();
  const goToView = useGoToProjectView({ workspaceId, projectId, currentRoute });
  const pluginViews = useProjectPluginViews(workspaceId, projectId);
  const layouts: LayoutOption[] = [
    ...TASK_LAYOUTS.map(({ id, labelKey, icon: Icon }) => ({
      id,
      label: t(labelKey),
      icon: <Icon className="size-4" />,
    })),
    ...pluginViews.map((view) => ({
      id: pluginLayoutId(view),
      label: view.title,
      icon: <PluginIcon icon={view.icon} className="size-4" />,
    })),
  ];

  return (
    <LayoutButtons
      layouts={layouts}
      currentView={currentView}
      onSelect={goToView}
    />
  );
}
