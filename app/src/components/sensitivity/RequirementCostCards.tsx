import type {
  BindingDiagnosis,
  RequirementCostCard,
} from "../../api/sensitivity";

/** What each requirement costs, one statement to a card. */
export function RequirementCostCards({
  cards,
}: {
  cards: readonly RequirementCostCard[];
}) {
  return (
    <section
      aria-label="Requirement cost summary"
      className="grid gap-2 md:grid-cols-3"
    >
      {cards.map(({ id, headline, detail, severity }) => {
        const limit = severity === "limit";
        return (
          <article
            key={id}
            className={`px-4 py-3.5 ${
              limit
                ? "rounded-lg bg-accent-wash text-accent-dark"
                : "studio-panel text-ink-muted"
            }`}
          >
            <h2
              className={`m-0 text-balance text-[16px] font-semibold leading-[1.3] ${
                limit ? "" : "text-ink"
              }`}
            >
              {headline}
            </h2>
            {detail ? <p className="m-0 mt-1 text-small">{detail}</p> : null}
          </article>
        );
      })}
    </section>
  );
}

/** The limit that governs the design, then every limit with its figures. */
export function BindingDiagnosisPanel({
  diagnosis: { headline, margins },
}: {
  diagnosis: BindingDiagnosis;
}) {
  return (
    <section
      aria-label="Binding limit diagnosis"
      className="studio-panel overflow-clip"
    >
      <h2 className="m-0 px-5 pb-2 pt-4 text-[16px] font-semibold text-ink">
        {headline}
      </h2>
      <dl className="m-0">
        {margins.map(({ label, detail, status }) => {
          const failed = status === "infeasible";
          return (
            <div
              key={label}
              className={`flex flex-wrap justify-between gap-x-4 border-t border-studio-fill px-5 py-2 ${
                failed ? "bg-accent-wash text-accent-dark" : ""
              }`}
            >
              <dt className={failed ? "font-medium" : "text-ink"}>
                {label}
                {failed ? ": not met" : ""}
              </dt>
              <dd className="m-0 text-right">{detail}</dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
