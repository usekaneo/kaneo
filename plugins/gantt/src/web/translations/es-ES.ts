import type { Messages } from "./en-US.js";

export const esES = {
  view: {
    title: "Gantt",
  },
  status: {
    planned: "Planeado",
  },
  title: "Diagrama de Gantt",
  jumpToToday: "Ir a hoy",
  hideTasks: "Esconder tareas",
  showTasks: "Mostrar tareas",
  noTasks: "No hay tareas planificadas",
  noTasksSubtitle:
    "Añade una fecha de comienzo, fecha de vencimiento o ambas para a las tareas para mostrarlas en la línea temporal del proyecto.",
  noTasksFound: "No se han encontrado tareas",
  noMatches: "Ninguna tarea coincide con tu búsqueda o tus filtros.",
  taskHeader: "Tarea",
  updateDatesError: "Error al actualizar las fechas de la tarea",
  resizeStart: "Cambiar la fecha de comienzo",
  resizeDue: "Cambiar la fecha de vencimiento",
  taskAriaLabel: "{{title}}: abrir o arrastrar para mover",
  previousPeriod: "Periodo anterior",
  nextPeriod: "Periodo siguiente",
  periodStart: "Fecha de inicio de la línea de tiempo",
  showTaskDates: "Mostrar las fechas de las tareas",
} satisfies Messages;
