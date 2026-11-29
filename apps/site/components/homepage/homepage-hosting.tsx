import Image from "next/image";
import { landing } from "@/lib/landing";
import { installationGuide, repository } from "@/lib/site-links";
import styles from "./homepage.module.css";

const { hosting } = landing.homepage;

export function HomepageHosting() {
  return (
    <section
      className={`${styles.wrap} ${styles.section}`}
      aria-labelledby="hosting-heading"
    >
      <div className={styles.hostingGrid}>
        <div
          className={`${styles.card} ${styles.darkCard}`}
          data-homepage-reveal
        >
          <div>
            <h2 id="hosting-heading">{hosting.title}</h2>
            <p>{hosting.description}</p>
          </div>
          <div className={styles.terminal}>
            <div>
              <span className={styles.terminalPrompt} aria-hidden="true">
                $
              </span>
              <code>docker compose up -d</code>
            </div>
            <div className={styles.terminalComment}>
              <span className={styles.terminalPrompt} aria-hidden="true">
                #
              </span>
              {hosting.commandNote}
            </div>
          </div>
          <a className={styles.cardLink} href={installationGuide}>
            {hosting.guide}{" "}
            <span aria-hidden="true" className={styles.arrow}>
              →
            </span>
          </a>
        </div>
        <div className={styles.card} data-homepage-reveal>
          <div>
            <h3>{hosting.sourceTitle}</h3>
            <p>{hosting.sourceDescription}</p>
          </div>
          <div
            className={`${styles.example} ${styles.row} ${styles.repository}`}
          >
            <Image
              src="/images/homepage/github.svg"
              alt=""
              width={24}
              height={24}
            />
            <span className={styles.mono}>usekaneo/kaneo</span>
            <span className={`${styles.badge} ${styles.neutral}`}>MIT</span>
          </div>
          <a className={styles.cardLink} href={repository}>
            {hosting.sourceLink}{" "}
            <span aria-hidden="true" className={styles.arrow}>
              →
            </span>
          </a>
        </div>
      </div>
    </section>
  );
}
