import type { ReactElement } from "react";
import { render as renderEmail } from "react-email";
import { config } from "dotenv-mono";
import * as nodemailer from "nodemailer";
import { type EmailSubject, loadBrandName } from "./brand";
import { BrandNameContext } from "./components/brand-name-context";
import { instanceHost } from "./components/instance-host";
import { getSmtpTransportOptions, isSmtpConfigured } from "./smtp-config";
import { getSmtpErrorDetails } from "./smtp-error-details";
import AccountPasswordEmail, {
  type AccountPasswordEmailProps,
} from "./templates/account-password";
import EmailVerificationEmail, {
  type EmailVerificationEmailProps,
} from "./templates/email-verification";
import MagicLinkEmail, {
  type MagicLinkEmailProps,
} from "./templates/magic-link";
import NotificationEmail, {
  type NotificationEmailProps,
} from "./templates/notification";
import OtpEmail, { type OtpEmailProps } from "./templates/otp";
import TestEmail, { type TestEmailProps } from "./templates/test-email";
import PasswordResetEmail, {
  type PasswordResetEmailProps,
} from "./templates/password-reset";
import TrialReminderEmail, {
  type TrialReminderEmailProps,
} from "./templates/trial-reminder";
import WorkspaceInvitationEmail, {
  type WorkspaceInvitationEmailProps,
} from "./templates/workspace-invitation";

config();

const transporter = nodemailer.createTransport(getSmtpTransportOptions());

export type EmailResult = {
  success: boolean;
  reason?: "SMTP_NOT_CONFIGURED";
};

async function message(
  to: string,
  subject: EmailSubject,
  template: ReactElement,
) {
  const instanceName = await loadBrandName();
  const html = await renderEmail(
    <BrandNameContext.Provider value={instanceName}>
      {template}
    </BrandNameContext.Provider>,
  );
  return {
    from: process.env.SMTP_FROM,
    to,
    html,
    subject: typeof subject === "function" ? subject(instanceName) : subject,
  };
}

// Background sign-in requests must give the same response regardless of delivery.
async function sendSignInEmail(
  kind: string,
  to: string,
  subject: EmailSubject,
  template: ReactElement,
) {
  if (!isSmtpConfigured()) return;
  try {
    await transporter.sendMail(await message(to, subject, template));
  } catch (error) {
    console.error(`Error sending ${kind} email`, getSmtpErrorDetails(error));
  }
}

async function sendEmail(
  kind: string,
  to: string,
  subject: EmailSubject,
  template: ReactElement,
): Promise<EmailResult> {
  if (!isSmtpConfigured()) {
    return { success: false, reason: "SMTP_NOT_CONFIGURED" };
  }
  try {
    await transporter.sendMail(await message(to, subject, template));
    return { success: true };
  } catch (error) {
    console.error(`Error sending ${kind} email`, getSmtpErrorDetails(error));
    throw new Error(`The ${kind} email could not be sent`);
  }
}

export const sendMagicLinkEmail = (
  to: string,
  subject: EmailSubject,
  data: MagicLinkEmailProps,
) =>
  sendSignInEmail(
    "magic link",
    to,
    subject,
    <MagicLinkEmail email={to} instance={instanceHost()} {...data} />,
  );

export const sendOtpEmail = (
  to: string,
  subject: EmailSubject,
  data: OtpEmailProps,
) =>
  sendSignInEmail(
    "OTP",
    to,
    subject,
    <OtpEmail email={to} instance={instanceHost()} {...data} />,
  );

export const sendPasswordResetEmail = (
  to: string,
  subject: EmailSubject,
  data: PasswordResetEmailProps,
) =>
  sendSignInEmail(
    "password reset",
    to,
    subject,
    <PasswordResetEmail email={to} instance={instanceHost()} {...data} />,
  );

export const sendWorkspaceInvitationEmail = (
  to: string,
  subject: EmailSubject,
  data: WorkspaceInvitationEmailProps,
) =>
  sendEmail(
    "workspace invitation",
    to,
    subject,
    <WorkspaceInvitationEmail instance={instanceHost()} {...data} to={to} />,
  );

export const sendNotificationEmail = (
  to: string,
  subject: EmailSubject,
  data: NotificationEmailProps,
) => sendEmail("notification", to, subject, <NotificationEmail {...data} />);

export const sendTrialReminderEmail = (
  to: string,
  subject: EmailSubject,
  data: TrialReminderEmailProps,
) =>
  sendEmail(
    "trial reminder",
    to,
    subject,
    <TrialReminderEmail email={to} {...data} />,
  );

export const sendAccountPasswordEmail = (
  to: string,
  subject: EmailSubject,
  data: AccountPasswordEmailProps,
) =>
  sendEmail(
    "account password",
    to,
    subject,
    <AccountPasswordEmail email={to} instance={instanceHost()} {...data} />,
  );

export const sendEmailVerificationEmail = (
  to: string,
  subject: EmailSubject,
  data: EmailVerificationEmailProps,
) =>
  sendEmail(
    "email verification",
    to,
    subject,
    <EmailVerificationEmail email={to} instance={instanceHost()} {...data} />,
  );

/**
 * Send the administrator's SMTP test. It throws the SMTP error itself so the
 * caller can tell the administrator what went wrong.
 */
export const sendTestEmail = async (
  to: string,
  subject: EmailSubject,
  data: Omit<TestEmailProps, "email" | "instance">,
): Promise<EmailResult> => {
  if (!isSmtpConfigured()) {
    return { success: false, reason: "SMTP_NOT_CONFIGURED" };
  }

  const email = await message(
    to,
    subject,
    <TestEmail email={to} instance={instanceHost()} {...data} />,
  );
  const testTransport = nodemailer.createTransport({
    ...getSmtpTransportOptions(),
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 10_000,
  });
  try {
    await testTransport.sendMail(email);
    return { success: true };
  } finally {
    testTransport.close();
  }
};
