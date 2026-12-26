import { ProductShowcase } from "@/components/landing/product-showcase";
import { SectionIntro } from "./section-intro";

export function HomepageProduct() {
  return (
    <section
      aria-labelledby="product-heading"
      className="wrap scroll-mt-8 pt-20 md:pt-32"
      id="product"
    >
      <SectionIntro id="product-heading" title="Have a look around">
        This is Kaneo with sample data. The board, backlog, calendar and Gantt
        chart all show the same tasks. Click a tab or a task to open it.
      </SectionIntro>
      <div className="mt-10 md:mt-14">
        <ProductShowcase />
      </div>
    </section>
  );
}
