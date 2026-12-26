import english from "@i18n/en-US.json";
import { createInstance } from "i18next";
import { describe, expect, it } from "vite-plus/test";
import { getAuditEntryDetail } from "./get-audit-entry-detail";

const translations = createInstance();
void translations.init({
  lng: "en-US",
  resources: { "en-US": english },
  interpolation: { escapeValue: false },
  initAsync: false,
});
const t = translations.t;

describe("getAuditEntryDetail", () => {
  it("keeps a custom role alongside translated instance roles", () => {
    const detail = getAuditEntryDetail(
      {
        action: "user.role_changed",
        metadata: { from: "user", to: "admin,custom" },
      },
      t,
    );
    expect(detail).toContain(english.settings.adminUsers.roles.user);
    expect(detail).toContain(english.settings.adminUsers.roles.admin);
    expect(detail).toContain("custom");
  });

  it("keeps unfamiliar fields alongside translated fields", () => {
    const detail = getAuditEntryDetail(
      { action: "user.updated", metadata: { fields: ["image", "locale"] } },
      t,
    );
    expect(detail).toContain(english.settings.adminAuditLog.fields.image);
    expect(detail).toContain("locale");
  });

  it("falls back to the member email and preserves literal role names", () => {
    const detail = getAuditEntryDetail(
      {
        action: "workspace.member_role_changed",
        metadata: {
          member: { id: "u1", name: "", email: "ada@example.com" },
          previousRole: "member",
          role: "admin,constructor",
        },
      },
      t,
    );
    expect(detail).toContain("ada@example.com");
    expect(detail).toContain(english.team.roles.member);
    expect(detail).toContain(english.team.roles.admin);
    expect(detail).toContain("constructor");
  });

  it("omits a detail when the event lacks metadata", () => {
    expect(
      getAuditEntryDetail({ action: "session.revoked_all", metadata: null }, t),
    ).toBeNull();
    expect(
      getAuditEntryDetail({ action: "role.created", metadata: { a: 1 } }, t),
    ).toBeNull();
  });
});
