import katex from "katex";
import "katex/dist/katex.min.css";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { PAGE_BUTTON, PAGE_FOCUS } from "../../components/pageButton";
import { CALCULATOR_CATALOG, type CalculatorMeta } from "./catalog";
import type { AdvisoryWarning } from "./validation";

export function FormulaBlock({
  tex,
  label,
}: {
  tex: string;
  label?: string;
}) {
  const html = katex.renderToString(tex, {
    throwOnError: false,
    displayMode: true,
    output: "html",
  });
  return (
    <div className="overflow-x-auto rounded-md bg-studio-canvas px-4 py-3 text-ink">
      {label ? (
        <p className="m-0 pb-1 text-[13px] text-ink-muted">{label}</p>
      ) : null}
      <div
        className="[&_.katex-display]:my-1 [&_.katex]:text-[16px]"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}

export function CalculatorField({
  id,
  label,
  unit,
  value,
  onChange,
  error,
  help,
  required = true,
  inputMode = "decimal",
}: {
  id: string;
  label: string;
  unit?: string;
  value: string;
  onChange: (next: string) => void;
  error?: string;
  help?: string;
  required?: boolean;
  inputMode?: "decimal" | "numeric";
}) {
  const errorId = `${id}-error`;
  const helpId = `${id}-help`;
  const isEmpty = value.trim() === "";

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-[14px] font-medium text-ink">
          {label}
          {required ? (
            <span className="ml-1 text-[13px] font-normal text-ink-muted">
              (required)
            </span>
          ) : null}
        </label>
        {unit ? (
          <span className="text-[13px] text-ink-muted">{unit}</span>
        ) : null}
      </div>
      <input
        id={id}
        type="text"
        inputMode={inputMode}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Not set"
        aria-required={required}
        aria-invalid={Boolean(error && !isEmpty)}
        aria-describedby={
          [help ? helpId : null, error && !isEmpty ? errorId : null]
            .filter(Boolean)
            .join(" ") || undefined
        }
        className={`min-h-[40px] w-full rounded-md bg-studio-canvas px-3 text-right text-[15px] text-ink placeholder:text-ink-muted ${
          error && !isEmpty ? "bg-accent-wash text-accent-dark" : ""
        } ${PAGE_FOCUS}`}
      />
      {help ? (
        <p id={helpId} className="m-0 text-[13px] text-ink-muted">
          {help}
        </p>
      ) : null}
      {error && !isEmpty ? (
        <p
          id={errorId}
          role="alert"
          className="m-0 rounded-md bg-accent-wash px-2.5 py-1.5 text-[13px] text-accent-dark"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function UnresolvedResultsPanel({
  title,
  waitingFor,
  missingLabels,
  formError,
}: {
  title: string;
  waitingFor: string;
  missingLabels: readonly string[];
  formError?: string;
}) {
  return (
    <section
      aria-label="Results waiting for inputs"
      className="rounded-lg bg-studio-panel p-6"
    >
      <h2 className="m-0 text-[20px] font-semibold leading-[1.25] tracking-[-0.01em] text-ink">
        {title}
      </h2>
      {formError ? (
        <p
          role="alert"
          className="m-0 mt-3 rounded-md bg-accent-wash px-3.5 py-2.5 text-[14px] text-accent-dark"
        >
          {formError}
        </p>
      ) : (
        <p className="m-0 mt-2 text-[15px] text-ink-body">{waitingFor}</p>
      )}
      {missingLabels.length > 0 ? (
        <ul className="m-0 mt-4 flex flex-wrap gap-2 list-none p-0">
          {missingLabels.map((label) => (
            <li
              key={label}
              className="rounded-md bg-attention-wash px-2.5 py-1 text-[13px] font-medium text-ink"
            >
              {label}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

export function AdvisoryWarningsList({
  warnings,
}: {
  warnings: readonly AdvisoryWarning[];
}) {
  if (warnings.length === 0) return null;
  return (
    <section
      aria-label="Advisory notes"
      className="flex flex-col gap-2 rounded-lg bg-attention-wash p-4"
    >
      <h3 className="m-0 text-[14px] font-semibold text-ink">
        Advisory range check
      </h3>
      <ul className="m-0 list-disc pl-5 text-[14px] text-ink-body">
        {warnings.map((warning) => (
          <li key={warning.message}>{warning.message}</li>
        ))}
      </ul>
    </section>
  );
}

export function CalculatorShell({
  currentId,
  title,
  lead,
  exampleLabel,
  onLoadExample,
  onClear,
  hasAnyInput,
  controls,
  results,
  equations,
  citations,
}: {
  currentId: CalculatorMeta["id"];
  title: string;
  lead: string;
  exampleLabel: string;
  onLoadExample: () => void;
  onClear: () => void;
  hasAnyInput: boolean;
  controls: ReactNode;
  results: ReactNode;
  equations: ReactNode;
  citations: readonly string[];
}) {
  const currentCalculator = CALCULATOR_CATALOG.find(
    (item) => item.id === currentId
  );
  const otherCalculators = CALCULATOR_CATALOG.filter(
    (item) => item.id !== currentId
  );

  return (
    <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 pb-20 pt-8 text-[16px] leading-[1.5] text-ink sm:px-8">
      <nav aria-label="Breadcrumb" className="pb-4 text-[14px] text-ink-muted">
        <Link
          to="/calculators"
          className={`text-ink-body no-underline hover:underline ${PAGE_FOCUS}`}
        >
          Engineering calculators
        </Link>
        <span aria-hidden="true" className="px-2">
          /
        </span>
        <span className="text-ink">{title}</span>
      </nav>

      <header className="flex flex-wrap items-end justify-between gap-6 pb-8">
        <div className="max-w-[740px]">
          <h1 className="m-0 text-section text-ink">{title}</h1>
          <p className="m-0 pt-3 text-pretty text-[18px] text-ink-body">
            {lead}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onLoadExample}
            className={PAGE_BUTTON.quiet}
          >
            Load worked example
          </button>
          {hasAnyInput ? (
            <button
              type="button"
              onClick={onClear}
              className={PAGE_BUTTON.quiet}
            >
              Clear inputs
            </button>
          ) : null}
        </div>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
        <section
          aria-label="Calculator inputs"
          className="flex flex-col gap-5 rounded-lg bg-studio-panel p-5"
        >
          <div className="flex flex-col gap-1">
            <h2 className="m-0 text-[18px] font-semibold text-ink">Inputs</h2>
            <p className="m-0 text-[13px] text-ink-muted">
              Worked example: {exampleLabel}
            </p>
          </div>
          {controls}
        </section>

        <div className="flex min-w-0 flex-col gap-6">{results}</div>
      </div>

      <section
        aria-label="Equations and references"
        className="mt-10 grid gap-6 lg:grid-cols-2"
      >
        <div className="flex flex-col gap-4 rounded-lg bg-studio-panel p-6">
          <h2 className="m-0 text-[18px] font-semibold text-ink">
            Underlying equations and units
          </h2>
          {equations}
        </div>

        <div className="flex flex-col gap-4 rounded-lg bg-studio-panel p-6">
          <h2 className="m-0 text-[18px] font-semibold text-ink">References</h2>
          <ul className="m-0 flex flex-col gap-2 list-disc pl-5 text-[14px] text-ink-body">
            {citations.map((cite) => (
              <li key={cite}>{cite}</li>
            ))}
          </ul>
          {currentCalculator ? (
            <div className="pt-2">
              <Link
                to={`/guides/${currentCalculator.guideSlug}`}
                className={PAGE_BUTTON.quiet}
              >
                Read guide: {currentCalculator.guideTitle}
              </Link>
            </div>
          ) : null}
        </div>
      </section>

      <section
        aria-label="Continue in Ostrich"
        className="mt-8 flex flex-wrap items-center justify-between gap-6 rounded-lg bg-studio-panel p-6"
      >
        <div className="max-w-[640px]">
          <h2 className="m-0 text-[20px] font-semibold text-ink">
            Continue into a full aircraft design project
          </h2>
          <p className="m-0 pt-2 text-[15px] text-ink-body">
            Carry your sizing parameters into Ostrich to run constraint
            diagrams, drag buildup, component weights, performance, control
            surfaces, and a live 3D layout in your browser.
          </p>
        </div>
        <Link to="/projects/create" className={PAGE_BUTTON.go}>
          Start an aircraft project
        </Link>
      </section>

      <section aria-label="More calculators" className="mt-10">
        <h2 className="m-0 pb-4 text-[18px] font-semibold text-ink">
          Other engineering calculators
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {otherCalculators.map((calc) => (
            <Link
              key={calc.id}
              to={calc.path}
              className={`flex flex-col gap-2 rounded-lg bg-studio-panel p-5 text-ink no-underline transition-colors hover:bg-studio-fill ${PAGE_FOCUS}`}
            >
              <h3 className="m-0 text-[17px] font-semibold text-ink">
                {calc.name}
              </h3>
              <p className="m-0 text-[14px] text-ink-body">{calc.summary}</p>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
