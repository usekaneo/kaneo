import { landing } from "./landing";
import { appStoreUrl } from "./product";
import {
  cloudSignIn,
  discord,
  docsHref,
  repository,
  roadmap,
  sponsorPage,
} from "./site-links";

const { navigation } = landing;

export const primaryLinks = [
  { href: "/#product", label: navigation.product },
  { href: "/plugins", label: "Plugin preview" },
  { href: "/pricing", label: navigation.pricing },
  { href: docsHref("/core"), label: "Docs" },
  { href: "/guides", label: navigation.guides },
  { href: "/blog", label: navigation.blog },
];

export const secondaryLinks = [
  { href: "/alternatives", label: navigation.comparisons },
  { href: "/community", label: navigation.community },
  { href: roadmap, label: navigation.roadmap },
  { href: repository, label: "GitHub" },
];

export const footerGroups = [
  {
    title: navigation.product,
    links: [
      { href: "/#product", label: "Features" },
      { href: "/plugins", label: "Plugin preview" },
      { href: "/pricing", label: navigation.pricing },
      { href: cloudSignIn, label: "Kaneo Cloud" },
      { href: appStoreUrl, label: "iPhone and iPad app" },
      { href: roadmap, label: navigation.roadmap },
    ],
  },
  {
    title: navigation.resources,
    links: [
      { href: docsHref("/core"), label: navigation.docs },
      { href: "/guides", label: navigation.guides },
      { href: "/alternatives", label: navigation.comparisons },
      { href: "/blog", label: navigation.blog },
      { href: "/press", label: "Press kit" },
    ],
  },
  {
    title: navigation.community,
    links: [
      { href: "/community", label: "Community projects" },
      { href: repository, label: "GitHub" },
      { href: discord, label: "Discord" },
      {
        href: `${repository}/blob/main/CONTRIBUTING.md`,
        label: "Contributing",
      },
      { href: sponsorPage, label: "Sponsor Kaneo" },
    ],
  },
  {
    title: "Legal",
    links: [
      { href: "/privacy", label: "Privacy" },
      { href: "/terms", label: "Terms" },
      { href: `${repository}/blob/main/LICENSE`, label: "MIT license" },
      { href: "mailto:support@kaneo.app", label: "Support" },
    ],
  },
];
