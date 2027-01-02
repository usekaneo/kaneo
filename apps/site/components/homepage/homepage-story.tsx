import { landing } from "@/lib/landing";
import { HomepageSponsors } from "./homepage-sponsors";

export function HomepageStory() {
  return (
    <section
      aria-labelledby="why-heading"
      className="bg-fog py-20 md:py-32"
      id="why"
    >
      <div className="wrap">
        <figure className="grid gap-10 lg:grid-cols-[1fr_1.9fr] lg:gap-20">
          <figcaption>
            <h2 className="display display-md" id="why-heading">
              {landing.founder.title}
            </h2>
            <p className="mt-4 font-medium">Andrej Acevski</p>
            <p className="text-muted-foreground">Creator of Kaneo</p>
          </figcaption>
          <blockquote>
            <p className="display text-[clamp(1.75rem,3.7vw,3.25rem)] leading-[1.08]">
              “The problem wasn’t that these tools lacked features. It was that
              they had too many.”
            </p>
            <p className="mt-8 max-w-2xl text-lg text-muted-foreground leading-relaxed">
              {landing.founder.intro}
            </p>
          </blockquote>
        </figure>
        <HomepageSponsors />
      </div>
    </section>
  );
}
