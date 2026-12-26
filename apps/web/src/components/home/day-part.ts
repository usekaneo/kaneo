type DayPart = "morning" | "afternoon" | "evening";

export function getDayPart(): DayPart {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 18) return "afternoon";
  return "evening";
}
