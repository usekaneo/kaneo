import { render } from "react-email";
import { createElement } from "react";
import { expect, it } from "vite-plus/test";
import frFR from "../../../../i18n/fr-FR.json";
import WorkspaceInvitationEmail from "./workspace-invitation";

it("personalizes the translated invitation, role and expiry for its recipient", async () => {
  const html = await render(
    createElement(WorkspaceInvitationEmail, {
      workspaceName: "Équipe Produit",
      inviterName: "Camille",
      inviterEmail: "camille@example.com",
      invitationLink: "https://kaneo.example/invite/abc",
      to: "invite@example.com",
      locale: "fr-FR",
      role: "Membre",
      expiresAt: new Date("2026-10-13T12:00:00Z"),
      copy: frFR.invitations.email,
    }),
  );

  expect(html).toContain("Rejoindre Équipe Produit");
  expect(html).toContain("Camille (camille@example.com)");
  expect(html).toContain(
    "https://kaneo.example/invite/abc?email=invite%40example.com",
  );
  expect(html).toContain("Détails de l’invitation");
  expect(html).toContain("Membre");
  expect(html).toContain("13 oct. 2026");
});
