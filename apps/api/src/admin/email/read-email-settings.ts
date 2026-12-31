import { isSmtpConfigured } from "@kaneo/email";
import { isCodeSignInDisabledByEnv } from "../../instance-email/is-code-sign-in-disabled-by-env";
import { readSavedEmail } from "../../instance-email/read-saved-email";

export async function readEmailSettings() {
  const saved = await readSavedEmail();
  return {
    lockedByEnv: isSmtpConfigured(),
    codeSignInLockedByEnv: isCodeSignInDisabledByEnv(),
    saved: saved && {
      host: saved.host,
      port: saved.port,
      secure: saved.secure,
      username: saved.username,
      passwordConfigured: saved.passwordEncrypted !== null,
      from: saved.fromAddress,
      testedAt: saved.testedAt?.toISOString() ?? null,
      codeSignInEnabled: saved.codeSignInEnabled,
    },
  };
}
