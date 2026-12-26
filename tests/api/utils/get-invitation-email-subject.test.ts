import { describe, expect, it } from "vite-plus/test";
import { getInvitationEmailSubject } from "../../../apps/api/src/utils/get-invitation-email-subject";
import { getWorkspaceInvitationEmailCopy } from "../../../apps/api/src/utils/get-workspace-invitation-email-copy";
import { loadLocale } from "../../../i18n/resources";

describe("getInvitationEmailSubject", () => {
  it("uses the matching translation catalog for regional invitation emails", async () => {
    for (const locale of ["de-DE", "fr-FR", "ja-JP", "pt-BR"] as const) {
      expect(await loadLocale(locale), locale).toHaveProperty(
        "invitations.email",
        getWorkspaceInvitationEmailCopy(locale),
      );
    }
  });

  it("uses Traditional Chinese copy for zh-TW", () => {
    expect(getInvitationEmailSubject("zh-TW", "Alice", "產品團隊")).toBe(
      "Alice 邀請你加入 Kaneo 上的 產品團隊",
    );
  });

  it("uses the English fallback for unsupported locales", () => {
    expect(getInvitationEmailSubject("es-ES", "Alice", "Producto")).toBe(
      "Alice invited you to join Producto on Kaneo",
    );
  });
});
