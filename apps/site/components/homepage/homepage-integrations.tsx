import Image from "next/image";
import { landing } from "@/lib/landing";
import {
  notificationIntegrations,
  repositoryIntegrations,
} from "./integrations";
import { SectionHeading } from "./section-heading";
import styles from "./homepage.module.css";

const { integrations } = landing.homepage;
const groups = [
  {
    label: integrations.repositories,
    entries: repositoryIntegrations,
    className: styles.repositories,
  },
  {
    label: integrations.notifications,
    entries: notificationIntegrations,
    className: styles.notifications,
  },
];

export function HomepageIntegrations() {
  return (
    <section
      id="integrations"
      aria-labelledby="integrations-heading"
      className={`${styles.wrap} ${styles.section}`}
    >
      <SectionHeading
        id="integrations-heading"
        title={integrations.title}
        description={integrations.description}
      />
      {groups.map(({ label, entries, className }) => (
        <div key={label}>
          <h3 className={styles.groupLabel} data-homepage-reveal>
            {label}
          </h3>
          <ul className={`${styles.integrationGrid} ${className}`}>
            {entries.map(({ id, name }) => (
              <li key={id} data-homepage-reveal>
                <div className={styles.integrationIcon}>
                  <Image
                    src={`/images/homepage/${id}.svg`}
                    alt=""
                    width={24}
                    height={24}
                  />
                </div>
                <div>
                  <strong>{name}</strong>
                  <span>{integrations[id]}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
