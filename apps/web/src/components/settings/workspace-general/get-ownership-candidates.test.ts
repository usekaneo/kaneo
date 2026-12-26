import { expect, it } from "vite-plus/test";
import { getOwnershipCandidates } from "./get-ownership-candidates";

it("excludes the owner and the current user from transfer candidates", () => {
  const members = [
    { id: "m1", role: "owner", userId: "u1" },
    { id: "m2", role: "admin", userId: "u2" },
    { id: "m3", role: "member", userId: "u3" },
    { id: "m4", role: "admin", userId: "u4" },
  ];
  const { currentOwner, eligibleNewOwners } = getOwnershipCandidates(
    members,
    "u2",
  );
  expect(currentOwner?.id).toBe("m1");
  expect(eligibleNewOwners.map((member) => member.id)).toEqual(["m3", "m4"]);
});
