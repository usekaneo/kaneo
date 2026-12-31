import { describe, expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { stringWidth } from "../render/width.js";
import {
  invitationUrl,
  isPending,
  type ReceivedInvitationJson,
  type SentInvitationJson,
} from "./invitation-json.js";
import { renderReceivedInvitations } from "./render-invitation-list.js";

const ui = makeUi(plainCapabilities);

const now = new Date(2026, 9, 8, 12);

const sent: SentInvitationJson = {
  id: "inv_9f2c41a7d3",
  email: "grace@example.com",
  role: "member",
  status: "pending",
  expiresAt: new Date(2026, 9, 9, 12).toISOString(),
  createdAt: new Date(2026, 9, 7, 12).toISOString(),
  url: invitationUrl("http://localhost:5173/", "inv_9f2c41a7d3"),
};

const received: ReceivedInvitationJson = {
  id: "inv_4b1e88c2f0",
  email: "ada@example.com",
  workspaceId: "ws_side",
  workspaceName: "The Extremely Long Workspace Name Of Many Words",
  inviterName: "Someone With An Unusually Long Display Name",
  expiresAt: new Date(2026, 9, 15, 12).toISOString(),
};

describe("invitation helpers", () => {
  it("builds the accept link the web app shares", () => {
    expect(sent.url).toBe(
      "http://localhost:5173/invitation/accept/inv_9f2c41a7d3",
    );
  });

  it("treats canceled and expired invitations as not pending", () => {
    expect(isPending(sent, now)).toBe(true);
    expect(isPending({ ...sent, status: "canceled" }, now)).toBe(false);
    expect(
      isPending(
        { ...sent, expiresAt: new Date(2026, 9, 1).toISOString() },
        now,
      ),
    ).toBe(false);
  });
});

describe("renderReceivedInvitations", () => {
  it("keeps the id visible when names are long", () => {
    const lines = renderReceivedInvitations(ui, {
      invitations: [received],
      now,
    });
    expect(lines[1]?.endsWith("inv_4b1e88c2f0")).toBe(true);
    for (const line of lines) expect(stringWidth(line)).toBeLessThanOrEqual(80);
  });
});
