import {
  CalendarDays,
  CalendarRange,
  ListTodo,
  SquareKanban,
} from "lucide-react";
import messages from "../../../../../i18n/en-US.json";

export const projectViews = [
  { mode: "board", icon: SquareKanban, label: messages.landing.showcase.board },
  { mode: "list", icon: ListTodo, label: messages.landing.showcase.list },
  {
    mode: "calendar",
    icon: CalendarRange,
    label: messages.tasks.calendar.title,
  },
  { mode: "gantt", icon: CalendarDays, label: messages.landing.showcase.gantt },
] as const;

export type PreviewView = (typeof projectViews)[number]["mode"];
