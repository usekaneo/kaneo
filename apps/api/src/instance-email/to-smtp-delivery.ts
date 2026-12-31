import net from "node:net";
import type { SmtpDelivery } from "@kaneo/email";
import { resolveSmtpAddress } from "./resolve-smtp-address";

type MailServer = {
  host: string;
  port: number;
  secure: boolean;
  username: string | null;
  password: string | null;
  from: string;
};

export async function toSmtpDelivery(
  server: MailServer,
): Promise<SmtpDelivery> {
  return {
    from: server.from,
    transport: {
      host: await resolveSmtpAddress(server.host),
      port: server.port,
      secure: server.secure,
      requireTLS: true,
      ignoreTLS: false,
      // The connection uses an address, so name the host for its certificate.
      ...(net.isIP(server.host) ? {} : { servername: server.host }),
      ...(server.username && server.password
        ? { auth: { user: server.username, pass: server.password } }
        : {}),
    },
  };
}
