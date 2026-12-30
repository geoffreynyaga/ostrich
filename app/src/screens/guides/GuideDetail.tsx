import { Link, useParams } from "react-router-dom";

import { PAGE_BUTTON, PAGE_FOCUS } from "../../components/pageButton";
import NotFound from "../NotFound";
import { GuideCalculator } from "./guideCalculators";
import { getGuideBySlug, type Guide } from "./guideData";
import { InlineMath, MathBlock } from "./MathBlock";

function RelatedGuides({ slugs }: { slugs: string[] }) {
  const related = slugs
    .map((slug) => getGuideBySlug(slug))
    .filter((guide): guide is Guide => guide !== undefined);

  if (related.length === 0) return null;

  return (
    <section aria-label="Related guides" className="pt-10">
      <h2 className="m-0 pb-4 text-[20px] font-semibold leading-[1.25] tracking-[-0.01em] text-ink">
        Related guides
      </h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {related.map((item) => (
          <article
            key={item.slug}
            className="flex flex-col justify-between gap-3 rounded-lg bg-studio-panel p-5"
          >
            <div>
              <span className="inline-block rounded-md bg-studio-fill px-2 py-0.5 text-[13px] font-medium text-ink-body">
                {item.category}
              </span>
              <h3 className="m-0 pt-2.5 text-[17px] font-semibold leading-[1.3] text-ink">
                <Link
                  to={`/guides/${item.slug}`}
                  className={`text-ink no-underline hover:underline ${PAGE_FOCUS}`}
                >
                  {item.title}
                </Link>
              </h3>
            </div>
            <p className="m-0 text-[14px] text-ink-body">{item.summary}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

export default function GuideDetail() {
  const { slug } = useParams<{ slug: string }>();
  const guide = slug ? getGuideBySlug(slug) : undefined;

  if (!guide) {
    return <NotFound />;
  }

  return (
    <main className="mx-auto w-full max-w-[920px] flex-1 px-4 pb-20 pt-8 text-[16px] leading-[1.6] text-ink sm:px-8">
      <nav aria-label="Breadcrumb" className="pb-5 text-[14px] text-ink-muted">
        <Link
          to="/guides"
          className={`text-ink underline ${PAGE_FOCUS}`}
        >
          All guides
        </Link>
        <span aria-hidden="true" className="px-2">
          /
        </span>
        <span>{guide.category}</span>
      </nav>

      <header className="pb-8">
        <h1 className="m-0 text-section text-ink">{guide.title}</h1>
        <p className="m-0 pt-4 text-pretty text-[18px] leading-[1.5] text-ink-body">
          {guide.summary}
        </p>
      </header>

      <div className="flex flex-col gap-6">
        <section
          aria-labelledby="what-it-answers"
          className="rounded-lg bg-studio-panel p-6 sm:p-7"
        >
          <h2
            id="what-it-answers"
            className="m-0 pb-3 text-[20px] font-semibold leading-[1.25] tracking-[-0.01em] text-ink"
          >
            What this calculation answers
          </h2>
          <div className="flex flex-col gap-3 text-ink-body">
            {guide.whatItAnswers.map((paragraph) => (
              <p key={paragraph} className="m-0 text-pretty">
                {paragraph}
              </p>
            ))}
          </div>
        </section>

        <GuideCalculator slug={guide.slug} />

        <section
          aria-labelledby="governing-equations"
          className="flex flex-col gap-5"
        >
          <h2
            id="governing-equations"
            className="m-0 pt-2 text-[22px] font-semibold leading-[1.25] tracking-[-0.01em] text-ink"
          >
            Governing equations
          </h2>

          {guide.equations.map((equation) => (
            <article
              key={equation.title}
              className="rounded-lg bg-studio-panel p-6 sm:p-7"
            >
              <h3 className="m-0 text-[18px] font-semibold leading-[1.3] text-ink">
                {equation.title}
              </h3>

              <MathBlock tex={equation.tex} label={equation.texLabel} />

              <p className="m-0 pb-4 text-pretty text-[15px] text-ink-body">
                {equation.explanation}
              </p>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[14px]">
                  <thead>
                    <tr className="text-[13px] text-ink-muted">
                      <th scope="col" className="pb-2 pr-4 font-medium">
                        Symbol
                      </th>
                      <th scope="col" className="pb-2 pr-4 font-medium">
                        Meaning
                      </th>
                      <th
                        scope="col"
                        className="pb-2 text-right font-medium"
                      >
                        Units
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {equation.variables.map((variable) => (
                      <tr
                        key={variable.symbolTex}
                        className="border-t border-studio-fill"
                      >
                        <td className="whitespace-nowrap py-2 pr-4 align-top">
                          <InlineMath tex={variable.symbolTex} />
                        </td>
                        <td className="py-2 pr-4 align-top text-ink-body">
                          {variable.meaning}
                        </td>
                        <td className="whitespace-nowrap py-2 text-right align-top text-[13px] text-ink-muted">
                          {variable.units}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>
          ))}
        </section>

        <section
          aria-labelledby="design-tradeoffs"
          className="rounded-lg bg-studio-panel p-6 sm:p-7"
        >
          <h2
            id="design-tradeoffs"
            className="m-0 pb-4 text-[20px] font-semibold leading-[1.25] tracking-[-0.01em] text-ink"
          >
            Typical design trade-offs
          </h2>
          <div className="flex flex-col gap-5">
            {guide.tradeoffs.map((item) => (
              <div key={item.heading}>
                <h3 className="m-0 pb-1 text-[16px] font-semibold text-ink">
                  {item.heading}
                </h3>
                <p className="m-0 text-pretty text-[15px] text-ink-body">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section
          aria-labelledby="references"
          className="rounded-lg bg-studio-panel p-6 sm:p-7"
        >
          <h2
            id="references"
            className="m-0 pb-3 text-[20px] font-semibold leading-[1.25] tracking-[-0.01em] text-ink"
          >
            References
          </h2>
          <ul className="m-0 flex list-disc flex-col gap-2 pl-5 text-[15px] text-ink-body">
            {guide.references.map((reference) => (
              <li key={reference}>{reference}</li>
            ))}
          </ul>
        </section>

        <section
          aria-labelledby="apply-in-ostrich"
          className="rounded-lg bg-studio-panel p-6 sm:p-7"
        >
          <h2
            id="apply-in-ostrich"
            className="m-0 text-[20px] font-semibold leading-[1.25] tracking-[-0.01em] text-ink"
          >
            Apply this in Ostrich
          </h2>
          <p className="m-0 pt-2 text-pretty text-[15px] text-ink-body">
            Open the interactive workspace to run this calculation with your own
            inputs, or inspect completed aircraft and drone designs in the
            gallery.
          </p>
          <div className="flex flex-wrap gap-2.5 pt-5">
            <Link to={guide.primaryAction.to} className={PAGE_BUTTON.ink}>
              {guide.primaryAction.label}
            </Link>
            {guide.secondaryActions.map((action) => (
              <Link
                key={action.to}
                to={action.to}
                className={PAGE_BUTTON.quiet}
              >
                {action.label}
              </Link>
            ))}
          </div>
        </section>
      </div>

      <RelatedGuides slugs={guide.relatedSlugs} />
    </main>
  );
}
