import { Action } from "@/components/brand/action";
import { PageIntro } from "@/components/landing/page-intro";
import { SitePage } from "@/components/landing/site-page";

export default function NotFound() {
  return (
    <SitePage
      className="hidden"
      header={
        <PageIntro
          description="The page may have moved, or the link may be wrong."
          eyebrow="404"
          size="xl"
          title="Page not found"
        >
          <Action className="mt-9" href="/" tone="ink">
            Back to the homepage
          </Action>
        </PageIntro>
      }
    >
      {null}
    </SitePage>
  );
}
