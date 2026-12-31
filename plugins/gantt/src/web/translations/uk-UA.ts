import type { Messages } from "./en-US.js";

export const ukUA = {
  view: {
    title: "Гант",
  },
  status: {
    planned: "Заплановано",
  },
  title: "Часова шкала Ганта",
  jumpToToday: "Перейти до сьогодні",
  hideTasks: "Сховати завдання",
  showTasks: "Показати завдання",
  noTasks: "Немає запланованих завдань",
  noTasksSubtitle:
    "Додайте дату початку, дату завершення або обидві до завдань, щоб розмістити їх на часовій шкалі проєкту.",
  noTasksFound: "Завдання не знайдено",
  noMatches: "Немає завдань, що відповідають пошуку чи фільтрам.",
  taskHeader: "Завдання",
  updateDatesError: "Не вдалося оновити дати завдання",
  resizeStart: "Змінити дату початку",
  resizeDue: "Змінити дату завершення",
  taskAriaLabel: "{{title}}: відкрити або перетягнути для переміщення",
  previousPeriod: "Попередній період",
  nextPeriod: "Наступний період",
  periodStart: "Дата початку часової шкали",
  showTaskDates: "Показувати дати завдань",
} satisfies Messages;
