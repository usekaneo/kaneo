import Image from "next/image";
import { Navbar } from "@/components/landing/navbar";
import { landing } from "@/lib/landing";
import { HomepageActions } from "./homepage-actions";
import { featuredIntegrations } from "./integrations";
import styles from "./homepage.module.css";

const { hero, homepage } = landing;

export function HomepageHero() {
  return (
    <header className={styles.hero}>
      <div className={styles.sky} aria-hidden="true" />
      <Navbar overSky />

      <div className={styles.heroCopy}>
        <h1 className={styles.revealUp}>
          {hero.title} <br />
          {hero.titleAccent}
        </h1>
        <p className={`${styles.lead} ${styles.revealUp}`}>{homepage.lead}</p>
        <HomepageActions className={styles.revealUp} />
        <div className={`${styles.worksWith} ${styles.revealUp}`}>
          <span>{homepage.worksWith}</span>
          <ul className={styles.integrationIcons}>
            {featuredIntegrations.map(({ id, name }) => (
              <li key={id}>
                <Image
                  src={`/images/homepage/${id}.svg`}
                  alt={name}
                  width={20}
                  height={20}
                />
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className={`${styles.boardPreview} ${styles.revealUp}`}>
        <Image
          src="/images/homepage/board.webp"
          alt={homepage.boardAlt}
          width={2352}
          height={1200}
          preload
        />
      </div>
    </header>
  );
}
