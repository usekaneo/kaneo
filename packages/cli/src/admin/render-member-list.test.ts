import { describe, expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { stringWidth } from "../render/width.js";
import type { MemberJson } from "./member-json.js";
import { renderMemberList } from "./render-member-list.js";

const ui = makeUi(plainCapabilities);

const now = new Date(2026, 9, 8, 12);

const ada: MemberJson = {
  id: "u_ada",
  memberId: "m_ada",
  name: "Ada Lovelace",
  email: "ada@example.com",
  role: "owner",
  joinedAt: new Date(2026, 2, 3, 12).toISOString(),
};

describe("renderMemberList", () => {
  it("keeps combined roles visible when shortening long member details", () => {
    const long: MemberJson = {
      ...ada,
      name: "Grace Brewster Murray Hopper of the United States Navy",
      email: "grace.brewster.murray.hopper@navy.example.com",
      role: "admin,contractor",
    };
    const lines = renderMemberList(ui, { members: [ada, long], now });
    for (const line of lines) expect(stringWidth(line)).toBeLessThanOrEqual(80);
    expect(lines[2]).toContain("Admin, Contractor");
    expect(lines[2]).toContain("…");
  });
});
