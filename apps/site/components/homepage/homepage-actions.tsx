import { landing } from "@/lib/landing";
import { cloudSignUp, installationGuide } from "@/lib/site-links";
import styles from "./homepage.module.css";

export function HomepageActions({ className }: { className?: string }) {
  return (
    <div className={`${styles.actions} ${className ?? ""}`}>
      <a className={`${styles.button} ${styles.primary}`} href={cloudSignUp}>
        {landing.hero.cloudCta}
        <span aria-hidden="true" className={styles.arrow}>
          →
        </span>
      </a>
      <a
        className={`${styles.button} ${styles.secondary}`}
        href={installationGuide}
      >
        {landing.homepage.selfHost}
      </a>
    </div>
  );
}
