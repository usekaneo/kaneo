import { Circle, CircleCheck } from "lucide-react";
import Image from "next/image";
import { landing } from "@/lib/landing";
import { SectionHeading } from "./section-heading";
import styles from "./homepage.module.css";

const { features } = landing.homepage;
const { example } = features;
const dates = ["Oct 6", "Oct 9", "Oct 12", "Oct 15", "Oct 18", "Oct 21"];

export function HomepageFeatures() {
  return (
    <section
      id="features"
      aria-labelledby="features-heading"
      className={`${styles.wrap} ${styles.section}`}
    >
      <SectionHeading
        id="features-heading"
        title={features.title}
        description={features.description}
      />
      <div className={styles.featureGrid}>
        <article
          className={`${styles.card} ${styles.wide}`}
          data-homepage-reveal
        >
          <div>
            <h3>{features.subtasks.title}</h3>
            <p>{features.subtasks.description}</p>
          </div>
          <div className={`${styles.example} ${styles.taskExample}`}>
            <div className={`${styles.row} ${styles.spread}`}>
              <span className={styles.taskId}>WEB-160</span>
              <div className={`${styles.row} ${styles.taskTags}`}>
                <span className={`${styles.pill} ${styles.priority}`}>
                  {example.high}
                </span>
                <span className={`${styles.pill} ${styles.neutral}`}>
                  {dates[2]}
                </span>
              </div>
            </div>
            <div>
              <div className={styles.taskTitle}>{example.publish}</div>
              <div className={styles.taskDescription}>
                {example.description}
              </div>
            </div>
            <div className={styles.taskDetails}>
              <div className={`${styles.row} ${styles.spread}`}>
                <span className={styles.progressLabel}>{example.progress}</span>
                <div className={styles.progress} aria-hidden="true" />
              </div>
              <div className={styles.row}>
                <CircleCheck
                  size={18}
                  className={styles.checkIcon}
                  aria-hidden="true"
                />
                <span className={`${styles.subtask} ${styles.checked}`}>
                  {example.copyReview}
                </span>
              </div>
              <div className={styles.row}>
                <Circle size={18} color="#c3c8d4" aria-hidden="true" />
                <span className={styles.subtask}>{example.mobileReview}</span>
              </div>
            </div>
          </div>
        </article>

        <article
          className={`${styles.card} ${styles.narrow} ${styles.darkCard}`}
          data-homepage-reveal
        >
          <div>
            <h3>{features.sync.title}</h3>
            <p>{features.sync.description}</p>
          </div>
          <div className={styles.chips}>
            <div
              className={`${styles.row} ${styles.chipRow} ${styles.pullRequest}`}
            >
              <Image
                src="/images/homepage/github.svg"
                alt="GitHub"
                width={20}
                height={20}
              />
              <span className={styles.chipTitle}>{example.pullRequest}</span>
              <span className={styles.taskId}>#482</span>
              <span className={`${styles.badge} ${styles.merged}`}>
                {example.merged}
              </span>
            </div>
            <div
              className={`${styles.row} ${styles.chipRow} ${styles.taskChip}`}
            >
              <span className={styles.taskId}>WEB-160</span>
              <span className={styles.chipTitle}>{example.publish}</span>
              <span className={`${styles.checked} ${styles.previousStatus}`}>
                {example.review}
              </span>
              <span className={`${styles.badge} ${styles.complete}`}>
                {example.done}
              </span>
            </div>
          </div>
        </article>

        <article
          className={`${styles.card} ${styles.narrow}`}
          data-homepage-reveal
        >
          <div>
            <h3>{features.dependencies.title}</h3>
            <p>{features.dependencies.description}</p>
          </div>
          <div>
            <div
              className={`${styles.row} ${styles.chipRow} ${styles.example}`}
            >
              <span className={styles.taskId}>WEB-161</span>
              <span className={styles.chipTitle}>{example.mobileReview}</span>
              <span className={`${styles.badge} ${styles.inProgress}`}>
                {example.inProgress}
              </span>
            </div>
            <div className={`${styles.row} ${styles.dependency}`}>
              {example.blocks}
            </div>
            <div
              className={`${styles.row} ${styles.chipRow} ${styles.example}`}
            >
              <span className={styles.taskId}>WEB-160</span>
              <span className={styles.chipTitle}>{example.publish}</span>
              <span className={`${styles.badge} ${styles.neutral}`}>
                {example.todo}
              </span>
            </div>
          </div>
        </article>

        <article
          className={`${styles.card} ${styles.wide}`}
          data-homepage-reveal
        >
          <div>
            <h3>{features.timeline.title}</h3>
            <p>{features.timeline.description}</p>
          </div>
          <div className={`${styles.example} ${styles.timeline}`}>
            <div className={styles.ganttHead}>
              {dates.map((date) => (
                <span key={date}>{date}</span>
              ))}
            </div>
            <div className={styles.ganttBody}>
              <div className={`${styles.ganttBar} ${styles.copyBar}`}>
                {example.copyReview}
              </div>
              <div className={`${styles.ganttBar} ${styles.mobileBar}`}>
                {example.mobileReview}
              </div>
              <div className={`${styles.ganttBar} ${styles.publishBar}`}>
                {example.publish}
              </div>
            </div>
          </div>
        </article>
      </div>
    </section>
  );
}
