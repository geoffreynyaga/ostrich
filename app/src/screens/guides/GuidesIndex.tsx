import { Link } from "react-router-dom";

import { PAGE_BUTTON, PAGE_FOCUS } from "../../components/pageButton";
import { GUIDES } from "./guideData";

export default function GuidesIndex() {
  return (
    <main className="mx-auto w-full max-w-[1144px] flex-1 px-4 pb-20 pt-10 text-[16px] leading-[1.55] text-ink sm:px-8">
      <header className="max-w-[720px]">
        <h1 className="m-0 text-section text-ink">
          Aircraft and drone design guides
        </h1>
        <p className="m-0 pt-4 text-pretty text-[18px] text-ink-body">
          Step-by-step engineering references for the sizing and aerodynamic
          calculations implemented in Ostrich, with governing equations, units,
          trade-offs, and textbook citations.
        </p>
      </header>

      <section
        aria-label="Engineering guides"
        className="grid gap-5 pt-10 md:grid-cols-2"
      >
        {GUIDES.map((guide) => (
          <article
            key={guide.slug}
            className="flex flex-col justify-between gap-5 rounded-lg bg-studio-panel p-6"
          >
            <div>
              <span className="inline-block rounded-md bg-studio-fill px-2.5 py-1 text-[13px] font-medium text-ink-body">
                {guide.category}
              </span>
              <h2 className="m-0 pt-3 text-[20px] font-semibold leading-[1.25] tracking-[-0.01em] text-ink">
                <Link
                  to={`/guides/${guide.slug}`}
                  className={`text-ink no-underline hover:underline ${PAGE_FOCUS}`}
                >
                  {guide.title}
                </Link>
              </h2>
              <p className="m-0 pt-2.5 text-pretty text-[15px] text-ink-body">
                {guide.summary}
              </p>
            </div>
            <div>
              <Link
                to={`/guides/${guide.slug}`}
                className={`inline-flex min-h-[36px] items-center text-[14px] font-semibold text-ink underline ${PAGE_FOCUS}`}
              >
                Read guide
              </Link>
            </div>
          </article>
        ))}
      </section>

      <section
        aria-label="Apply in Ostrich"
        className="mt-12 rounded-lg bg-studio-panel p-6 sm:p-8"
      >
        <h2 className="m-0 text-[22px] font-semibold leading-[1.25] tracking-[-0.01em] text-ink">
          Run these calculations on your own aircraft or drone
        </h2>
        <p className="m-0 max-w-[640px] pt-2.5 text-pretty text-[16px] text-ink-body">
          Every equation in these guides runs locally in Ostrich. Start a new
          general aviation project, size a fixed-wing or VTOL drone study, or
          inspect reference designs in the 3D gallery.
        </p>
        <div className="flex flex-wrap gap-2.5 pt-5">
          <Link to="/projects/create" className={PAGE_BUTTON.ink}>
            New aircraft project
          </Link>
          <Link to="/drones/create" className={PAGE_BUTTON.ink}>
            New drone study
          </Link>
          <Link to="/calculators" className={PAGE_BUTTON.quiet}>
            Open calculators
          </Link>
          <Link to="/gallery" className={PAGE_BUTTON.quiet}>
            Browse design gallery
          </Link>
        </div>
      </section>
    </main>
  );
}
