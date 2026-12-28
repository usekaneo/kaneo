import net from "node:net";
import type { SmtpDelivery } from "@kaneo/email";
import { decryptSecret } from "../notification-preferences/secrets";
import { getSavedEmail } from "./get-saved-email";
import { resolveSmtpAddress } from "./resolve-smtp-address";

export async function resolveSavedDelivery(): Promise<SmtpDelivery | null> {
  const saved = await getSavedEmail();
  if (!saved) return null;
  const password = decryptSecret(saved.passwordEncrypted);
  return {
    from: saved.fromAddress,
    transport: {
      host: await resolveSmtpAddress(saved.host),
      port: saved.port,
      secure: saved.secure,
      requireTLS: true,
      ignoreTLS: false,
      // The connection uses an address, so name the host for its certificate.
      ...(net.isIP(saved.host) ? {} : { servername: saved.host }),
      ...(saved.username && password
        ? { auth: { user: saved.username, pass: password } }
        : {}),
    },
  };
}
