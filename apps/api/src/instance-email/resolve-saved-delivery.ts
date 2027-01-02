import type { SmtpDelivery } from "@kaneo/email";
import { decryptSecret } from "../notification-preferences/secrets";
import { getSavedEmail } from "./get-saved-email";
import { toSmtpDelivery } from "./to-smtp-delivery";

export async function resolveSavedDelivery(): Promise<SmtpDelivery | null> {
  const saved = await getSavedEmail();
  if (!saved) return null;
  return toSmtpDelivery({
    ...saved,
    password: decryptSecret(saved.passwordEncrypted) ?? null,
    from: saved.fromAddress,
  });
}
