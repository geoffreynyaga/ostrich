import type {
  PerturbationPoint,
  SensitivityMetricSeries,
} from "../../api/sensitivity";
import { formatFigure } from "../../compute/tornado";
import { DataTable } from "../sheet/DataTable";
import { Hint } from "../sheet/Hint";
import { Panel } from "../sheet/Panel";

export function SensitivityTable({
  series,
  stepPercent,
  checked,
}: {
  series: SensitivityMetricSeries;
  stepPercent: number;
  /** False while there are no limits to hold the design to. */
  checked: boolean;
}) {
  const result = ({ metricValue, causesFailure }: PerturbationPoint) => (
    <span className={causesFailure ? "text-accent-dark" : undefined}>
      {metricValue === null
        ? "No solution"
        : formatFigure(metricValue, series.decimals)}
    </span>
  );
  const columns = [
    { id: "requirement", header: "Requirement" },
    { id: "value", header: "Now ± change" },
    { id: "low", header: `At −${stepPercent}%` },
    { id: "high", header: `At +${stepPercent}%` },
    { id: "rate", header: "Rate" },
    ...(checked ? [{ id: "limits", header: "Limits" }] : []),
  ];
  const rows = series.items.map((item) => ({
    id: item.id,
    cells: {
      requirement: (
        <>
          <span className="font-medium text-ink">{item.label}</span>
          {item.uncounted ? (
            <span className="block text-small text-ink-muted">
              {item.uncounted.note}{" "}
              <Hint
                inputId={`sensitivity-${item.id}`}
                spec={{ label: item.label, body: item.uncounted.reason }}
              />
            </span>
          ) : null}
        </>
      ),
      value: (
        <span className="whitespace-nowrap">
          {formatFigure(item.baselineParameter, item.parameterDecimals)}{" "}
          {item.stepLabel} {item.parameterUnit}
        </span>
      ),
      low: result(item.low),
      high: result(item.high),
      rate: item.marginalRateLabel,
      limits:
        item.status === "feasible" ? (
          "Met"
        ) : (
          <span className="text-accent-dark">{item.statusNote}</span>
        ),
    },
  }));

  return (
    <Panel title={`${series.label}, ${series.unit}`} flush>
      <DataTable columns={columns} rows={rows} />
    </Panel>
  );
}
