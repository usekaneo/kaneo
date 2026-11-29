import { CodeXml, ListChecks, LockKeyhole, Zap } from "lucide-react";
import Image from "next/image";
import { landing } from "@/lib/landing";
import { SectionHeading } from "./section-heading";
import styles from "./homepage.module.css";

const { agent } = landing.homepage;
const capabilities = [
  { ...agent.plan, Icon: ListChecks },
  { ...agent.code, Icon: CodeXml },
  { ...agent.automate, Icon: Zap },
  { ...agent.models, Icon: LockKeyhole },
];

export function HomepageAgent() {
  return (
    <section
      id="agent"
      aria-labelledby="agent-heading"
      className={`${styles.wrap} ${styles.section}`}
    >
      <SectionHeading
        id="agent-heading"
        title={agent.title}
        description={agent.description}
      />
      <div data-homepage-reveal className={styles.agentShot}>
        <Image
          src="/images/homepage/agent.webp"
          alt={agent.imageAlt}
          width={2360}
          height={1640}
          loading="lazy"
        />
      </div>
      <div className={styles.capabilities}>
        {capabilities.map(({ title, description, Icon }) => (
          <div key={title} data-homepage-reveal>
            <Icon size={24} strokeWidth={1.8} aria-hidden="true" />
            <h3>{title}</h3>
            <p>{description}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
