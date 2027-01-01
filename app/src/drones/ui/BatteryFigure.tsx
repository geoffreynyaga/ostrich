import type { EnergyResult } from "../model/energy";

const FILLS: Record<string, string> = {
  outbound: "bg-chart-blue",
  station: "bg-chart-amber",
  return: "bg-chart-green",
  hover: "bg-chart-purple",
  transition: "bg-ink-body",
  turns: "bg-ink-muted",
};

const wattHours = (value: number) => `${Math.round(value)} Wh`;

/** Energy each charge gives up, phase by phase, against what it holds. */
export function BatteryFigure({ result }: { result: EnergyResult }) {
  const {
    packs,
    usableWh,
    reserveWh,
    hoverWh,
    transitionWh,
    turns,
    accounting,
  } = result;
  const most = Math.max(1, usableWh, ...packs.map(({ drawnWh }) => drawnWh));
  const share = (value: number) => `${(value / most) * 100}%`;
  const budgetedTurnsWh = turns?.budgeted ? turns.extraWh : 0;
  return (
    <div className="flex flex-col gap-7">
      {packs.map(({ phases, drawnWh }, index) => {
        const segments = [
          ...phases.map(({ id, label, totalWh }) => ({ id, label, totalWh })),
          ...(hoverWh > 0 ? [{ id: "hover", label: "Hover", totalWh: hoverWh }] : []),
          ...(transitionWh > 0
            ? [{ id: "transition", label: "Transitions", totalWh: transitionWh }]
            : []),
          ...(budgetedTurnsWh > 0
            ? [{ id: "turns", label: "Survey turns", totalWh: budgetedTurnsWh }]
            : []),
        ];
        return (
          <div key={phases[0].id}>
            <p className="m-0 mb-1 text-copy text-ink-body">
              {packs.length > 1 ? `Charge ${index + 1}: ` : ""}
              {wattHours(drawnWh)} used of {wattHours(usableWh)} deliverable
              {" "}({wattHours(accounting.nominalWh)} nominal,{" "}
              {wattHours(accounting.cutoffHoldbackWh)} physical cutoff,{" "}
              {wattHours(reserveWh)} policy reserve)
            </p>
            <div aria-hidden="true" className="relative mt-3 pb-7">
              <div className="flex h-9 gap-0.5 overflow-hidden rounded-md bg-studio-fill">
                {segments.map(({ id, totalWh }) => (
                  <span
                    key={id}
                    className={FILLS[id] ?? "bg-ink-muted"}
                    style={{ width: share(totalWh) }}
                  />
                ))}
              </div>
              {reserveWh > 0 ? (
                <span
                  className="absolute -top-1.5 bottom-0 border-l-2 border-dashed border-ink"
                  style={{ left: share(usableWh - reserveWh) }}
                >
                  <span className="absolute bottom-0 right-2 whitespace-nowrap text-small text-ink-body">
                    Reserve starts ({wattHours(accounting.missionAllowanceWh)})
                  </span>
                </span>
              ) : null}
              <span
                className="absolute -top-1.5 bottom-0 border-l-2 border-ink"
                style={{ left: share(usableWh) }}
              />
            </div>
            <ul className="m-0 mt-2 flex list-none flex-wrap gap-x-6 gap-y-1.5 p-0 text-copy text-ink-body">
              {segments.map(({ id, label, totalWh }) => (
                <li key={id} className="flex items-center gap-2">
                  <span
                    className={`h-3 w-3 rounded-sm ${FILLS[id] ?? "bg-ink-muted"}`}
                  />
                  {label}
                  <span className="text-ink">{wattHours(totalWh)}</span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
