import data from "@/constants/sponsors.json";

export type Sponsor = {
  login: string;
  name: string | null;
  avatarUrl: string;
  tier: number | null;
  founding: boolean;
};

const NEON = "Neon-Open-Source-Treasury";

// Neon and Blacksmith are shown with their own logos instead of an avatar.
export const currentSponsors = (data.current as Sponsor[]).filter(
  (sponsor) => sponsor.login !== NEON,
);
export const neonSponsors = (data.current as Sponsor[]).some(
  (sponsor) => sponsor.login === NEON,
);
export const pastSponsors = data.past as Sponsor[];

/** Higher GitHub Sponsors tiers get a larger picture, as the tier rewards promise. */
export function avatarSize(tier: number | null) {
  if (tier === null) return "size-14";
  if (tier >= 250) return "size-28";
  if (tier >= 100) return "size-24";
  if (tier >= 15) return "size-20";
  return "size-14";
}
