import type { Messages } from "./en-US.js";

export const daDK = {
  view: {
    title: "Gantt",
  },
  status: {
    planned: "Planlagt",
  },
  title: "Gantt-tidslinje",
  jumpToToday: "Gå til i dag",
  hideTasks: "Skjul opgaver",
  showTasks: "Vis opgaver",
  noTasks: "Ingen planlagte opgaver",
  noTasksSubtitle:
    "Tilføj en startdato, en forfaldsdato eller begge dele til opgaver for at placere dem på projektets tidslinje.",
  noTasksFound: "Ingen opgaver fundet",
  noMatches: "Ingen opgaver matcher din søgning eller dine filtre.",
  taskHeader: "Opgave",
  updateDatesError: "Opgavens datoer kunne ikke opdateres",
  resizeStart: "Justér startdato",
  resizeDue: "Justér forfaldsdato",
  taskAriaLabel: "{{title}}: åbn, eller træk for at flytte",
  previousPeriod: "Forrige periode",
  nextPeriod: "Næste periode",
  periodStart: "Tidslinjens startdato",
  showTaskDates: "Vis opgavedatoer",
} satisfies Messages;
