import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import {
  sendMagicLinkEmail,
  sendNotificationEmail,
  sendOtpEmail,
  sendPasswordResetEmail,
  sendTrialReminderEmail,
  sendWorkspaceInvitationEmail,
} from "./send-email";

const smtp = vi.hoisted(() => ({ sendMail: vi.fn() }));
vi.mock("nodemailer", () => ({ createTransport: () => smtp }));
vi.mock("dotenv-mono", () => ({ config: vi.fn() }));

const to = "recipient@example.test";
const link = "https://example.test/secret";
const invitation = {
  to,
  invitationLink: link,
  workspaceName: "Example",
  inviterName: "Admin",
  inviterEmail: "admin@example.test",
};

beforeEach(() => {
  vi.stubEnv("SMTP_HOST", "smtp.example.test");
  vi.stubEnv("SMTP_FROM", "mailer@example.test");
  vi.spyOn(console, "error").mockImplementation(() => {});
  smtp.sendMail.mockReset().mockRejectedValue(
    Object.assign(new Error("Private SMTP response for " + to), {
      code: "EENVELOPE",
      responseCode: 550,
      response: link,
    }),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("keeps background sign-in errors private and logs only safe SMTP details", async () => {
  await sendMagicLinkEmail(to, "Login", { magicLink: link });
  await sendOtpEmail(to, "One-time code", { otp: "123456" });
  await sendPasswordResetEmail(to, "Reset", { resetLink: link });
  expect(console.error).toHaveBeenCalledTimes(3);
  for (const [message, details] of vi.mocked(console.error).mock.calls) {
    expect(message).toMatch(/^Error sending .+ email$/);
    expect(details).toEqual({ code: "EENVELOPE", responseCode: 550 });
  }
});

it.each([
  [
    "workspace invitation",
    () => sendWorkspaceInvitationEmail(to, "Invitation", invitation),
  ],
  [
    "notification",
    () =>
      sendNotificationEmail(to, "Task", {
        title: "Task",
        message: "Task updated",
      }),
  ],
  [
    "trial reminder",
    () =>
      sendTrialReminderEmail(to, "Trial", {
        workspaceName: "Example",
        daysLeft: 3,
        billingUrl: link,
      }),
  ],
] as const)(
  "reports a failed %s without forwarding the SMTP response",
  async (kind, send) => {
    await expect(send()).rejects.toThrow(`The ${kind} email could not be sent`);
    expect(console.error).toHaveBeenCalledWith(`Error sending ${kind} email`, {
      code: "EENVELOPE",
      responseCode: 550,
    });
  },
);

it("does not attempt delivery without a configured sender", async () => {
  vi.stubEnv("SMTP_FROM", "");
  await sendOtpEmail(to, "One-time code", { otp: "123456" });
  expect(
    await sendWorkspaceInvitationEmail(to, "Invitation", invitation),
  ).toEqual({ success: false, reason: "SMTP_NOT_CONFIGURED" });
  expect(smtp.sendMail).not.toHaveBeenCalled();
});
