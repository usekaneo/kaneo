import { SitePage } from "@/components/landing/site-page";
import { ArrowDown } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import type { ReactNode } from "react";
import { PageIntro } from "@/components/landing/page-intro";
import { Action } from "@/components/brand/action";
import { PageSection } from "@/components/landing/page-section";
import { TextLink } from "@/components/landing/text-link";
import { press, pressLinks } from "@/lib/press";

export const metadata: Metadata = {
  title: press.title,
  description: press.description,
  alternates: { canonical: "/press" },
  openGraph: {
    title: `${press.title} | Kaneo`,
    description: press.description,
    url: "/press",
    images: [{ url: "/images/hero.png", width: 1200, height: 630 }],
  },
  twitter: {
    card: "summary_large_image",
    title: `${press.title} | Kaneo`,
    description: press.description,
    images: ["/images/hero.png"],
  },
};

const logos = [
  {
    title: press.darkLogo,
    detail: press.darkLogoDetail,
    alt: press.darkLogoAlt,
    src: "/logo-dark.svg",
    filename: "kaneo-wordmark-dark.svg",
    background: "bg-[#f5f5f5]",
    width: 450,
    height: 104,
  },
  {
    title: press.lightLogo,
    detail: press.lightLogoDetail,
    alt: press.lightLogoAlt,
    src: "/logo-light.svg",
    filename: "kaneo-wordmark-light.svg",
    background: "bg-[#141414]",
    width: 450,
    height: 104,
  },
  {
    title: press.icon,
    detail: press.iconDetail,
    alt: press.iconAlt,
    src: "/logo-512.png",
    filename: "kaneo-icon.png",
    background: "bg-[#e8e8e8]",
    width: 512,
    height: 512,
  },
];

const screenshots = [
  {
    title: press.lightScreenshot,
    alt: press.lightScreenshotAlt,
    src: "/images/light.png",
    filename: "kaneo-board-light.png",
    width: 3456,
    height: 2000,
  },
  {
    title: press.darkScreenshot,
    alt: press.darkScreenshotAlt,
    src: "/images/dark.png",
    filename: "kaneo-board-dark.png",
    width: 3456,
    height: 2000,
  },
  {
    title: press.lightListScreenshot,
    alt: press.lightListScreenshotAlt,
    src: "/images/product/list-light.png",
    filename: "kaneo-list-light.png",
    width: 3456,
    height: 2000,
  },
  {
    title: press.darkListScreenshot,
    alt: press.darkListScreenshotAlt,
    src: "/images/product/list-dark.png",
    filename: "kaneo-list-dark.png",
    width: 3456,
    height: 2000,
  },
  {
    title: press.lightTimelineScreenshot,
    alt: press.lightTimelineScreenshotAlt,
    src: "/images/product/timeline-light.png",
    filename: "kaneo-timeline-light.png",
    width: 3456,
    height: 2000,
  },
  {
    title: press.darkTimelineScreenshot,
    alt: press.darkTimelineScreenshotAlt,
    src: "/images/product/timeline-dark.png",
    filename: "kaneo-timeline-dark.png",
    width: 3456,
    height: 2000,
  },
  {
    title: press.lightTaskScreenshot,
    alt: press.lightTaskScreenshotAlt,
    src: "/images/product/task-light.png",
    filename: "kaneo-task-light.png",
    width: 3456,
    height: 2000,
  },
  {
    title: press.darkTaskScreenshot,
    alt: press.darkTaskScreenshotAlt,
    src: "/images/product/task-dark.png",
    filename: "kaneo-task-dark.png",
    width: 3456,
    height: 2000,
  },
];

function AssetCard({
  title,
  detail,
  src,
  filename,
  children,
}: {
  title: string;
  detail: string;
  src: string;
  filename: string;
  children: ReactNode;
}) {
  return (
    <a
      href={src}
      download={filename}
      aria-label={`${press.download} ${title}`}
      className="group block overflow-hidden rounded-2xl bg-(--tile,var(--fog)) transition-colors hover:bg-brand hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-4"
    >
      {children}
      <div className="flex items-center justify-between gap-3 px-5 py-4">
        <div>
          <p className="font-semibold">{title}</p>
          <p className="mt-0.5 text-sm opacity-70">{detail}</p>
        </div>
        <ArrowDown aria-hidden="true" className="size-5 shrink-0" />
      </div>
    </a>
  );
}

export default function PressPage() {
  return (
    <SitePage
      header={
        <PageIntro
          description={press.intro}
          eyebrow={press.title}
          title={press.headline}
        >
          <Action
            className="mt-9"
            download
            href="/press/kaneo-press-kit.zip"
            tone="ink"
          >
            <ArrowDown aria-hidden="true" className="size-5" />
            {press.downloadKit}
          </Action>
        </PageIntro>
      }
    >
      <PageSection id="logos" title={press.logosTitle}>
        <div className="grid gap-4 sm:grid-cols-3">
          {logos.map((logo) => (
            <AssetCard key={logo.src} {...logo}>
              <div
                className={`flex aspect-[4/3] items-center justify-center p-8 ${logo.background}`}
              >
                <Image
                  src={logo.src}
                  alt={logo.alt}
                  width={logo.width}
                  height={logo.height}
                  className={
                    logo.width === 512 ? "size-20 rounded-2xl" : "h-auto w-full"
                  }
                />
              </div>
            </AssetCard>
          ))}
        </div>

        <ul className="mt-8 grid gap-x-10 gap-y-3 text-muted-foreground leading-relaxed md:grid-cols-3">
          <li>{press.usageContrast}</li>
          <li>{press.usageProportions}</li>
          <li>{press.usageSpace}</li>
        </ul>
      </PageSection>

      <PageSection id="screenshots" title={press.screenshotsTitle} tone="fog">
        <div className="grid gap-4 sm:grid-cols-2">
          {screenshots.map((screenshot) => (
            <AssetCard
              key={screenshot.src}
              {...screenshot}
              detail={`${screenshot.width} × ${screenshot.height}, PNG`}
            >
              <Image
                src={screenshot.src}
                alt={screenshot.alt}
                width={screenshot.width}
                height={screenshot.height}
                className="h-auto w-full"
                sizes="(min-width: 1200px) 568px, (min-width: 640px) calc(50vw - 32px), calc(100vw - 48px)"
              />
            </AssetCard>
          ))}
        </div>
      </PageSection>

      <PageSection className="grid gap-14 lg:grid-cols-[1.9fr_1fr] lg:gap-20">
        <div>
          <h2 className="display display-md">{press.boilerplateTitle}</h2>
          <p className="mt-4 max-w-2xl text-lg text-muted-foreground leading-relaxed">
            {press.boilerplate}
          </p>
        </div>
        <div>
          <h2 className="display display-md">{press.contactTitle}</h2>
          <p className="mt-4 text-lg text-muted-foreground leading-relaxed">
            {press.contactBody}
          </p>
          <TextLink
            className="mt-4 inline-block text-lg"
            href={`mailto:${pressLinks.email}`}
          >
            {pressLinks.email}
          </TextLink>
        </div>
      </PageSection>
    </SitePage>
  );
}
