import type { getAdminEmailSettings } from "./get-admin-email-settings";

export type AdminEmailSettings = Awaited<
  ReturnType<typeof getAdminEmailSettings>
>;
export type SavedAdminEmail = NonNullable<AdminEmailSettings["saved"]>;

export type AdminEmailValues = {
  host: string;
  port: number;
  secure: boolean;
  username: string | null;
  password?: string;
  from: string;
};
