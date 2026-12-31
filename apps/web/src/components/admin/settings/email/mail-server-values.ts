import type {
  AdminEmailValues,
  SavedAdminEmail,
} from "@/fetchers/admin/email-settings-types";

export type MailServerForm = {
  host: string;
  port: string;
  secure: boolean;
  username: string;
  password: string;
  from: string;
};

export const DEFAULT_PORTS = { tls: "465", starttls: "587" };

export function toForm(saved: SavedAdminEmail | null): MailServerForm {
  return {
    host: saved?.host ?? "",
    port: String(saved?.port ?? DEFAULT_PORTS.starttls),
    secure: saved?.secure ?? false,
    username: saved?.username ?? "",
    password: "",
    from: saved?.from ?? "",
  };
}

export function toValues(form: MailServerForm): AdminEmailValues {
  const username = form.username.trim() || null;
  return {
    host: form.host.trim(),
    port: Number(form.port),
    secure: form.secure,
    username,
    ...(username && form.password ? { password: form.password } : {}),
    from: form.from.trim(),
  };
}

/** Mirrors the API: a saved password only goes to the server it was saved for. */
export function canKeepPassword(
  form: MailServerForm,
  saved: SavedAdminEmail | null,
) {
  return (
    saved?.passwordConfigured === true &&
    form.host.trim() === saved.host &&
    Number(form.port) === saved.port &&
    form.username.trim() === saved.username
  );
}
