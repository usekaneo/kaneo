import { describe, expect, it } from "vite-plus/test";
import { normalizeGenericWebhookConfig } from "../../../../apps/api/src/plugins/generic-webhook/config";

describe("generic webhook reminder config", () => {
  it("keeps reminders opt-in with a one-day default lead time", () => {
    const config = normalizeGenericWebhookConfig({
      webhookUrl: "https://example.com/hooks/kaneo",
    });

    expect(config.events?.dueDateReminder).toBe(false);
    expect(config.events?.taskDeleted).toBe(false);
    expect(config.events?.taskMoved).toBe(false);
    expect(config.events?.taskDueDateChanged).toBe(false);
    expect(config.events?.taskAssigneeChanged).toBe(false);
    expect(config.events?.taskUnassigned).toBe(false);
    expect(config.dueDateReminderLeadTimeMinutes).toBe(1440);
  });
});
