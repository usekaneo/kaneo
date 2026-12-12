import { HomepageAgent } from "@/components/homepage/homepage-agent";
import { HomepageClosing } from "@/components/homepage/homepage-closing";
import { HomepageFaq } from "@/components/homepage/homepage-faq";
import { HomepageFeatures } from "@/components/homepage/homepage-features";
import { Footer } from "@/components/landing/footer";
import { HomepageHero } from "@/components/homepage/homepage-hero";
import { HomepageHosting } from "@/components/homepage/homepage-hosting";
import { HomepageIntegrations } from "@/components/homepage/homepage-integrations";
import styles from "@/components/homepage/homepage.module.css";
import { RevealOnScroll } from "@/components/homepage/reveal-on-scroll";
import { landing } from "@/lib/landing";

export default function HomePage() {
  return (
    <div className={styles.home}>
      <HomepageHero />
      <main>
        <HomepageFeatures />
        <HomepageAgent />
        <HomepageIntegrations />
        <HomepageHosting />
        <HomepageFaq />
        <figure id="why" className={styles.quote} data-homepage-reveal>
          <blockquote>
            <p>“{landing.homepage.founderQuote}”</p>
          </blockquote>
          <figcaption>
            <div className={styles.founderName}>Andrej Acevski</div>
            <div className={styles.founderRole}>
              {landing.homepage.founderRole}
            </div>
          </figcaption>
        </figure>
        <HomepageClosing />
      </main>
      <Footer onHomepage />
      <RevealOnScroll />
    </div>
  );
}
