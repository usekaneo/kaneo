import net from "node:net";
import { z } from "../../openapi";

const HOSTNAME =
  /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i;
const ADDRESS = /^[^\s<>@,;"]+@[^\s<>@,;"]+$/;
const NAMED_ADDRESS = /^[^\r\n<>@,;"]+ <([^<>]+)>$/;

function isSender(value: string) {
  return ADDRESS.test(NAMED_ADDRESS.exec(value)?.[1] ?? value);
}

export const updateEmailBody = z.object({
  host: z
    .string()
    .trim()
    .refine((value) => net.isIP(value) !== 0 || HOSTNAME.test(value), {
      message: "Enter a host name or IP address without a scheme or port",
    })
    .openapi({ description: "SMTP host name or IP address." }),
  port: z.number().int().min(1).max(65_535),
  secure: z.boolean().openapi({
    description:
      "True connects with TLS, usually on port 465. False upgrades with STARTTLS, usually on port 587, and never sends unencrypted.",
  }),
  username: z.string().trim().min(1).max(320).nullable(),
  password: z.string().min(1).max(1024).optional().openapi({
    description:
      "Write-only. Omit it to keep the saved password, which is only allowed while the host, port, and username stay the same.",
  }),
  from: z.string().trim().max(320).refine(isSender, {
    message: "Enter an address such as Kaneo <kaneo@example.com>",
  }),
});

export type UpdateEmailInput = z.infer<typeof updateEmailBody>;

export const updateCodeSignInBody = z.object({ enabled: z.boolean() });

export const emailSettingsSchema = z
  .object({
    lockedByEnv: z.boolean().openapi({
      description:
        "True when `SMTP_HOST` and `SMTP_FROM` are set. They win over saved settings.",
    }),
    codeSignInLockedByEnv: z.boolean().openapi({
      description:
        "True when `DISABLE_EMAIL_OTP_SIGN_IN` or `DISABLE_LOGIN_FORM` turns email codes off.",
    }),
    saved: z
      .object({
        host: z.string(),
        port: z.number(),
        secure: z.boolean(),
        username: z.string().nullable(),
        passwordConfigured: z.boolean(),
        from: z.string(),
        testedAt: z.string().nullable().openapi({
          description:
            "When the mail server last accepted a test email with these settings.",
        }),
        codeSignInEnabled: z.boolean(),
      })
      .nullable()
      .openapi({ description: "Saved settings, or null when none are saved." }),
  })
  .openapi("InstanceEmailSettings");
