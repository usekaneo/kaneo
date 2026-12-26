import { describe, expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { renderInvites } from "./render-invitation-change.js";

const ui = makeUi(plainCapabilities);

describe("renderInvites", () => {
  it("offers a fallback link only for the recipient whose email failed", () => {
    const lines = renderInvites(ui, [
      {
        id: "inv_1",
        email: "grace@example.com",
        role: "member",
        resent: false,
        emailSent: false,
        url: "http://localhost:5173/invitation/accept/inv_1",
      },
      {
        id: "inv_2",
        email: "alan@example.com",
        role: "admin",
        resent: true,
        emailSent: true,
        url: "http://localhost:5173/invitation/accept/inv_2",
      },
    ]).join("\n");
    expect(lines).toContain("grace@example.com");
    expect(lines).toContain("http://localhost:5173/invitation/accept/inv_1");
    expect(lines).toContain("alan@example.com");
    expect(lines).not.toContain("inv_2");
  });
});
