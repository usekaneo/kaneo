import Link from "next/link";
import { PageIntro } from "@/components/landing/page-intro";
import { SitePage } from "@/components/landing/site-page";
import { Button } from "@/components/ui/button";
import { landing } from "@/lib/landing";

export default function NotFound() {
  return (
    <SitePage>
      <section className="px-6 py-20 md:py-28">
        <PageIntro eyebrow="404" title={landing.homepage.notFound}>
          <Button
            size="lg"
            className="mt-8 rounded-full"
            render={<Link href="/" />}
          >
            {landing.navigation.home}
          </Button>
        </PageIntro>
      </section>
    </SitePage>
  );
}
