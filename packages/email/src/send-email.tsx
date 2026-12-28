import type { ReactElement } from "react";
import { render as renderEmail } from "react-email";
import { config } from "dotenv-mono";
import * as nodemailer from "nodemailer";
import { type EmailSubject, loadBrandName } from "./brand";
import { BrandNameContext } from "./components/brand-name-context";
import { instanceHost } from "./components/instance-host";
import { getSmtpTransportOptions } from "./smtp-config";
import { loadSmtpDelivery, type SmtpDelivery } from "./smtp-delivery";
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

// Refuse to start with SMTP variables that can never work.
getSmtpTransportOptions();

export type EmailResult = {
  success: boolean;
  reason?: "SMTP_NOT_CONFIGURED";
};

async function message(
  from: string,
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
    from,
    to,
    html,
    subject: typeof subject === "function" ? subject(instanceName) : subject,
  };
}

async function deliver(
  delivery: SmtpDelivery,
  to: string,
  subject: EmailSubject,
  template: ReactElement,
) {
  await nodemailer
    .createTransport(delivery.transport)
    .sendMail(await message(delivery.from, to, subject, template));
}

// Background sign-in requests must give the same response regardless of delivery.
async function sendSignInEmail(
  kind: string,
  to: string,
  subject: EmailSubject,
  template: ReactElement,
) {
  try {
    const delivery = await loadSmtpDelivery();
    if (!delivery) return;
    await deliver(delivery, to, subject, template);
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
  try {
    const delivery = await loadSmtpDelivery();
    if (!delivery) return { success: false, reason: "SMTP_NOT_CONFIGURED" };
    await deliver(delivery, to, subject, template);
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
  const delivery = await loadSmtpDelivery();
  if (!delivery) return { success: false, reason: "SMTP_NOT_CONFIGURED" };

  const email = await message(
    delivery.from,
    to,
    subject,
    <TestEmail email={to} instance={instanceHost()} {...data} />,
  );
  const testTransport = nodemailer.createTransport({
    ...delivery.transport,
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
