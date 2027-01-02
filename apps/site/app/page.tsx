import { HomepageClosing } from "@/components/homepage/homepage-closing";
import { HomepageFaq } from "@/components/homepage/homepage-faq";
import { HomepageFeatures } from "@/components/homepage/homepage-features";
import { HomepageHero } from "@/components/homepage/homepage-hero";
import { HomepageHosting } from "@/components/homepage/homepage-hosting";
import { HomepageIntegrations } from "@/components/homepage/homepage-integrations";
import { HomepagePlugins } from "@/components/homepage/homepage-plugins";
import { HomepageProduct } from "@/components/homepage/homepage-product";
import { HomepageStory } from "@/components/homepage/homepage-story";
import { Footer } from "@/components/landing/footer";

export default function HomePage() {
  return (
    <>
      <HomepageHero />
      <main>
        <HomepageProduct />
        <HomepageFeatures />
        <HomepagePlugins />
        <HomepageIntegrations />
        <HomepageHosting />
        <HomepageStory />
        <HomepageFaq />
        <HomepageClosing />
      </main>
      <Footer />
    </>
  );
}
