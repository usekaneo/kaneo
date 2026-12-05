import { landing } from "@/lib/landing";
import { SectionHeading } from "./section-heading";
import styles from "./homepage.module.css";

const { product } = landing;
const { faq } = landing.homepage;
const questions = [
  { question: faq.hostingQuestion, answer: faq.hostingAnswer },
  { question: product.planning.question, answer: faq.planningAnswer },
  { question: product.sso.question, answer: faq.ssoAnswer },
  { question: product.agents.question, answer: faq.agentsAnswer },
];

export function HomepageFaq() {
  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className={`${styles.wrap} ${styles.section}`}
    >
      <SectionHeading id="faq-heading" title={product.title} />
      <div className={styles.faq}>
        {questions.map(({ question, answer }) => (
          <div key={question} data-homepage-reveal>
            <h3>{question}</h3>
            <p>{answer}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
