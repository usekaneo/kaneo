import {
  AppWindow,
  Command,
  LayoutDashboard,
  type LucideIcon,
  PanelRight,
  Server,
} from "lucide-react";

export type ExtensionPointId = "view" | "panel" | "page" | "command" | "server";

export const extensionPoints: {
  id: ExtensionPointId;
  title: string;
  description: string;
  Icon: LucideIcon;
}[] = [
  {
    id: "view",
    title: "Project views",
    description:
      "Another layout next to Board, List and Calendar. In Kaneo 3, Gantt will be a built-in plugin.",
    Icon: LayoutDashboard,
  },
  {
    id: "panel",
    title: "Task panels",
    description:
      "An extra section on every task, for example progress, estimates or a sign-off.",
    Icon: PanelRight,
  },
  {
    id: "page",
    title: "Workspace pages",
    description: "A full page with its own entry in the sidebar.",
    Icon: AppWindow,
  },
  {
    id: "command",
    title: "Commands",
    description: "Extra actions in the command palette.",
    Icon: Command,
  },
  {
    id: "server",
    title: "Server code",
    description:
      "API routes, task events, scheduled jobs and storage in Kaneo’s database.",
    Icon: Server,
  },
];
