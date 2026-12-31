import type { Messages } from "./en-US.js";

export const koKR = {
  view: {
    title: "간트",
  },
  status: {
    planned: "계획됨",
  },
  title: "간트 타임라인",
  jumpToToday: "오늘로 이동",
  hideTasks: "작업 숨기기",
  showTasks: "작업 표시",
  noTasks: "일정이 지정된 작업이 없습니다",
  noTasksSubtitle: "작업에 시작일이나 마감일을 지정하면 타임라인에 표시됩니다.",
  noTasksFound: "검색 결과가 없습니다",
  noMatches: "검색 또는 필터와 일치하는 작업이 없습니다.",
  taskHeader: "작업",
  updateDatesError: "작업 일정을 변경하지 못했습니다.",
  resizeStart: "시작일 조정",
  resizeDue: "마감일 조정",
  taskAriaLabel: "{{title}}: 열거나 드래그하여 이동",
  previousPeriod: "이전 기간",
  nextPeriod: "다음 기간",
  periodStart: "타임라인 시작일",
  showTaskDates: "작업 날짜 보기",
} satisfies Messages;
