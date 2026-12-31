export type CalendarLabel = {
  id: string;
  name: string;
  color: string;
};

export type CalendarLabelOption = {
  value: string;
  label: string;
  color: string;
};

export function getCalendarLabelOptions(
  labels: CalendarLabel[],
): CalendarLabelOption[] {
  return labels
    .map((label) => ({
      value: label.id,
      label: label.name,
      color: label.color,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
}
