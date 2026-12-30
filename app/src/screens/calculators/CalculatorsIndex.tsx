import { Link } from "react-router-dom";

import { PAGE_BUTTON, PAGE_FOCUS } from "../../components/pageButton";
import { FormulaBlock } from "./CalculatorShell";
import { CALCULATOR_CATALOG } from "./catalog";

export default function CalculatorsIndex() {
  return (
    <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 pb-20 pt-10 text-[16px] leading-[1.5] text-ink sm:px-8">
      <header className="flex flex-wrap items-end justify-between gap-6 pb-10">
        <div className="max-w-[740px]">
          <h1 className="m-0 text-section text-ink">
            Aircraft engineering calculators
          </h1>
          <p className="m-0 pt-3 text-pretty text-[18px] text-ink-body">
            Standalone conceptual aircraft sizing calculators that run directly
            in your browser using standard textbook methods and the ISA
            atmosphere model. No project setup or sign-in required.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link to="/projects/create" className={PAGE_BUTTON.go}>
            Start an aircraft project
          </Link>
          <Link to="/drones/create" className={PAGE_BUTTON.ink}>
            Design a drone
          </Link>
          <Link to="/guides" className={PAGE_BUTTON.quiet}>
            Read engineering guides
          </Link>
        </div>
      </header>

      <section
        aria-label="Standalone calculators"
        className="grid gap-6 md:grid-cols-3"
      >
        {CALCULATOR_CATALOG.map((calc) => (
          <article
            key={calc.id}
            className="flex flex-col justify-between gap-5 rounded-lg bg-studio-panel p-6"
          >
            <div className="flex flex-col gap-4">
              <div>
                <h2 className="m-0 text-[20px] font-semibold leading-[1.25] tracking-[-0.01em] text-ink">
                  <Link
                    to={calc.path}
                    className={`text-ink no-underline hover:underline ${PAGE_FOCUS}`}
                  >
                    {calc.name}
                  </Link>
                </h2>
                <p className="m-0 pt-2 text-[15px] text-ink-body">
                  {calc.summary}
                </p>
              </div>

              <FormulaBlock tex={calc.tex} />

              <ul className="m-0 flex flex-col gap-1 list-disc pl-5 text-[14px] text-ink-body">
                {calc.outputs.map((output) => (
                  <li key={output}>{output}</li>
                ))}
              </ul>
            </div>

            <Link to={calc.path} className={`${PAGE_BUTTON.ink} w-full`}>
              Open {calc.shortTitle.toLowerCase()} calculator
            </Link>
          </article>
        ))}
      </section>

      <section
        aria-label="Full aircraft design workflow"
        className="mt-12 flex flex-wrap items-center justify-between gap-6 rounded-lg bg-studio-panel p-6"
      >
        <div className="max-w-[680px]">
          <h2 className="m-0 text-[20px] font-semibold text-ink">
            Need linked sizing, drag, performance, and 3D layout?
          </h2>
          <p className="m-0 pt-2 text-[15px] text-ink-body">
            Open a full Ostrich aircraft design project to link takeoff weight,
            constraint diagrams, airfoil selection, drag buildup, structural
            loads, flight performance, and control surfaces in one workspace.
          </p>
        </div>
        <Link to="/projects/create" className={PAGE_BUTTON.ink}>
          Create aircraft project
        </Link>
      </section>
    </main>
  );
}
