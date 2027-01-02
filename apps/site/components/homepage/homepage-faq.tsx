import { landing } from "@/lib/landing";
import { productAnswers } from "@/lib/product";

export function HomepageFaq() {
  return (
    <section
      aria-labelledby="faq-heading"
      className="wrap grid gap-10 py-20 md:py-32 lg:grid-cols-[1fr_1.9fr] lg:gap-20"
      id="faq"
    >
      <h2 className="display display-lg" id="faq-heading">
        {landing.product.title}
      </h2>
      <div className="border-foreground border-t-2">
        {productAnswers.map(({ question, answer, link, href }) => (
          <details className="group border-b" key={question}>
            <summary className="display display-sm flex cursor-pointer list-none items-center justify-between gap-6 rounded-sm py-6 focus-visible:outline-2 focus-visible:outline-ring md:text-2xl [&::-webkit-details-marker]:hidden">
              <h3 className="[font:inherit] [letter-spacing:inherit]">
                {question}
              </h3>
              <span
                aria-hidden="true"
                className="relative size-5 shrink-0 before:absolute before:inset-x-0 before:top-2 before:h-1 before:rounded-full before:bg-current after:absolute after:inset-y-0 after:left-2 after:w-1 after:rounded-full after:bg-current after:transition-transform after:duration-200 group-open:after:scale-y-0"
              />
            </summary>
            <div className="max-w-2xl pb-8">
              <p className="text-[1.0625rem] text-muted-foreground leading-relaxed">
                {answer}
              </p>
              <a
                className="mt-3 inline-flex min-h-11 items-center rounded-sm font-medium underline decoration-2 decoration-brand underline-offset-4 hover:decoration-current focus-visible:outline-2 focus-visible:outline-ring"
                href={href}
              >
                {link}
              </a>
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}
