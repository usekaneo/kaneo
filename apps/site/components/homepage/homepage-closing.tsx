import { landing } from "@/lib/landing";
import { HomepageActions } from "./homepage-actions";
import styles from "./homepage.module.css";

export function HomepageClosing() {
  return (
    <section className={styles.closing} aria-labelledby="closing-heading">
      <div className={styles.closingInner}>
        <h2 id="closing-heading" data-homepage-reveal>
          {landing.homepage.closingTitle}
        </h2>
        <div data-homepage-reveal>
          <HomepageActions />
        </div>
        <p className={styles.trialNote} data-homepage-reveal>
          {landing.hero.trialNote}
        </p>
      </div>
    </section>
  );
}
