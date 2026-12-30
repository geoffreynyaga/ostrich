import { useMemo, useState } from "react";

import { LineChart, niceDomain } from "../../components/chart/LineChart";
import { CHOICE_OPTION, CHOICE_TRACK } from "../../components/choiceOption";
import { PAGE_FOCUS } from "../../components/pageButton";
import {
  AdvisoryWarningsList,
  CalculatorField,
  CalculatorShell,
  FormulaBlock,
  UnresolvedResultsPanel,
} from "./CalculatorShell";
import {
  convertStallSpeedInputs,
  EMPTY_STALL_SPEED_INPUTS,
  evaluateStallSpeed,
  STALL_SPEED_WORKED_EXAMPLE,
  type StallSpeedField,
  type StallSpeedInputs,
  type UnitSystem,
} from "./validation";

type ChartMode = "altitude" | "clmax";

const FIELD_LABELS: Record<UnitSystem, Record<StallSpeedField, string>> = {
  imperial: {
    wingLoading: "Wing loading (lb/ft²)",
    clMax: "Maximum lift coefficient (CLmax)",
    altitude: "ISA altitude (ft)",
  },
  metric: {
    wingLoading: "Wing loading (kg/m²)",
    clMax: "Maximum lift coefficient (CLmax)",
    altitude: "ISA altitude (m)",
  },
};

const fmt = (value: number, digits = 1) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

export default function StallSpeedCalculator() {
  const [units, setUnits] = useState<UnitSystem>("imperial");
  const [chartMode, setChartMode] = useState<ChartMode>("altitude");
  const [inputs, setInputs] = useState<StallSpeedInputs>(
    EMPTY_STALL_SPEED_INPUTS
  );

  const evaluation = useMemo(
    () => evaluateStallSpeed(inputs, units),
    [inputs, units]
  );

  const switchUnits = (next: UnitSystem) => {
    if (next === units) return;
    setInputs((current) => convertStallSpeedInputs(current, units, next));
    setUnits(next);
  };

  const hasAnyInput =
    inputs.wingLoading.trim() !== "" ||
    inputs.clMax.trim() !== "" ||
    inputs.altitude.trim() !== "";

  const controls = (
    <>
      <div className="flex flex-col gap-1.5">
        <span className="text-[14px] font-medium text-ink">Units</span>
        <div
          role="group"
          aria-label="Unit system"
          className={`flex gap-[3px] rounded-md p-[3px] ${CHOICE_TRACK}`}
        >
          {(
            [
              ["imperial", "Imperial (lb/ft², ft)"],
              ["metric", "Metric (kg/m², m)"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={units === value}
              onClick={() => switchUnits(value)}
              className={`min-h-[36px] flex-1 rounded-[5px] px-3 text-[13px] font-medium transition-colors ${PAGE_FOCUS} ${CHOICE_OPTION}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <CalculatorField
        id="stall-wing-loading"
        label="Wing loading"
        unit={units === "imperial" ? "lb/ft²" : "kg/m²"}
        value={inputs.wingLoading}
        onChange={(wingLoading) =>
          setInputs((prev) => ({ ...prev, wingLoading }))
        }
        error={evaluation.ok ? undefined : evaluation.fieldErrors.wingLoading}
        help="Aircraft weight divided by wing reference area (W/S)."
      />

      <CalculatorField
        id="stall-clmax"
        label="Maximum lift coefficient (CLmax)"
        unit="—"
        value={inputs.clMax}
        onChange={(clMax) => setInputs((prev) => ({ ...prev, clMax }))}
        error={evaluation.ok ? undefined : evaluation.fieldErrors.clMax}
        help="Typical clean wing: 1.2–1.6; with landing flaps: 1.8–2.6."
      />

      <CalculatorField
        id="stall-altitude"
        label="ISA altitude"
        unit={units === "imperial" ? "ft" : "m"}
        value={inputs.altitude}
        onChange={(altitude) => setInputs((prev) => ({ ...prev, altitude }))}
        error={evaluation.ok ? undefined : evaluation.fieldErrors.altitude}
        help={
          units === "imperial"
            ? "Standard-day altitude from 0 to 65,617 ft."
            : "Standard-day altitude from 0 to 20,000 m."
        }
      />
    </>
  );

  const results = evaluation.ok ? (
    <>
      <section
        aria-label="Stall speed results"
        className="flex flex-col gap-5 rounded-lg bg-studio-panel p-6"
      >
        <div>
          <h2 className="m-0 text-[22px] font-semibold leading-[1.25] tracking-[-0.015em] text-ink">
            True stall speed is{" "}
            {units === "imperial"
              ? `${fmt(evaluation.result.stallSpeedKtas, 1)} KTAS`
              : `${fmt(evaluation.result.stallSpeedMps, 1)} m/s`}{" "}
            at{" "}
            {units === "imperial"
              ? `${Math.round(evaluation.result.altitudeFt).toLocaleString("en-US")} ft`
              : `${Math.round(evaluation.result.altitudeM).toLocaleString("en-US")} m`}
          </h2>
          <p className="m-0 pt-1.5 text-[15px] text-ink-body">
            Equivalent (sea-level) stall speed is{" "}
            {fmt(evaluation.result.stallSpeedKeas, 1)} KEAS (
            {fmt(evaluation.result.stallSpeedMph, 1)} mph,{" "}
            {fmt(evaluation.result.stallSpeedKmh, 1)} km/h).
          </p>
        </div>

        <dl className="m-0 grid gap-4 border-t border-studio-fill pt-4 sm:grid-cols-3">
          <div>
            <dt className="text-[13px] text-ink-muted">True stall speed</dt>
            <dd className="m-0 pt-1 text-[20px] font-semibold text-ink">
              {fmt(evaluation.result.stallSpeedKtas, 1)} kt
            </dd>
            <span className="text-[13px] text-ink-muted">
              {fmt(evaluation.result.stallSpeedMps, 1)} m/s ·{" "}
              {fmt(evaluation.result.stallSpeedFps, 1)} ft/s
            </span>
          </div>
          <div>
            <dt className="text-[13px] text-ink-muted">
              Equivalent stall speed
            </dt>
            <dd className="m-0 pt-1 text-[20px] font-semibold text-ink">
              {fmt(evaluation.result.stallSpeedKeas, 1)} KEAS
            </dd>
            <span className="text-[13px] text-ink-muted">
              1.3 Vs approach:{" "}
              {units === "imperial"
                ? `${fmt(evaluation.result.approachSpeedKtas, 1)} kt`
                : `${fmt(evaluation.result.approachSpeedMps, 1)} m/s`}
            </span>
          </div>
          <div>
            <dt className="text-[13px] text-ink-muted">ISA air density</dt>
            <dd className="m-0 pt-1 text-[20px] font-semibold text-ink">
              {evaluation.result.densityKgM3.toFixed(4)} kg/m³
            </dd>
            <span className="text-[13px] text-ink-muted">
              {evaluation.result.densitySlugFt3.toFixed(6)} slug/ft³ (σ ={" "}
              {evaluation.result.densityRatio.toFixed(3)})
            </span>
          </div>
        </dl>
      </section>

      <AdvisoryWarningsList warnings={evaluation.warnings} />

      <section
        aria-label="Stall speed relationship chart"
        className="flex flex-col gap-4 rounded-lg bg-studio-panel p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="m-0 text-[18px] font-semibold text-ink">
              {chartMode === "altitude"
                ? "Stall speed vs ISA altitude"
                : "Stall speed vs maximum lift coefficient"}
            </h3>
            <p className="m-0 pt-1 text-[14px] text-ink-body">
              {chartMode === "altitude"
                ? "True stall speed rises as air density drops with altitude, while equivalent stall speed stays constant."
                : "Higher maximum lift coefficients from flaps or slats lower stall speed at the same wing loading."}
            </p>
          </div>
          <div
            role="group"
            aria-label="Chart variable"
            className={`flex gap-[3px] rounded-md p-[3px] ${CHOICE_TRACK}`}
          >
            {(
              [
                ["altitude", "Vs vs altitude"],
                ["clmax", "Vs vs CLmax"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={chartMode === value}
                onClick={() => setChartMode(value)}
                className={`min-h-[34px] rounded-[5px] px-3 text-[13px] font-medium transition-colors ${PAGE_FOCUS} ${CHOICE_OPTION}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {chartMode === "altitude"
          ? (() => {
              const tas = evaluation.result.altitudeCurveTas;
              const eas = evaluation.result.altitudeCurveEas;
              const xDomain = niceDomain(0, tas[tas.length - 1][0], 5);
              const maxY = Math.max(...tas.map(([, y]) => y));
              const yDomain = niceDomain(0, maxY * 1.08, 5);
              const designX =
                units === "imperial"
                  ? evaluation.result.altitudeFt
                  : evaluation.result.altitudeM;
              const designY =
                units === "imperial"
                  ? evaluation.result.stallSpeedKtas
                  : evaluation.result.stallSpeedMps;
              const speedUnit = units === "imperial" ? "kt" : "m/s";
              const altUnit = units === "imperial" ? "ft" : "m";
              return (
                <LineChart
                  label={`Stall speed versus ISA altitude. At ${Math.round(designX)} ${altUnit}, true stall speed is ${fmt(designY, 1)} ${speedUnit}.`}
                  x={xDomain}
                  y={yDomain}
                  xLabel={`ISA altitude, ${altUnit}`}
                  yLabel={`Stall speed, ${speedUnit}`}
                  ground="#FDFCFA"
                  series={[
                    { label: "True (TAS)", main: true, points: tas },
                    {
                      label: "Equivalent (EAS)",
                      dash: "6 5",
                      points: eas,
                    },
                  ]}
                  point={{
                    at: [designX, designY],
                    label: `${fmt(designY, 1)} ${speedUnit}`,
                  }}
                />
              );
            })()
          : (() => {
              const curve = evaluation.result.clMaxCurveTas;
              const xDomain = niceDomain(
                curve[0][0],
                curve[curve.length - 1][0],
                6
              );
              const maxY = Math.max(...curve.map(([, y]) => y));
              const yDomain = niceDomain(0, maxY * 1.08, 5);
              const designY =
                units === "imperial"
                  ? evaluation.result.stallSpeedKtas
                  : evaluation.result.stallSpeedMps;
              const speedUnit = units === "imperial" ? "kt" : "m/s";
              return (
                <LineChart
                  label={`Stall speed versus maximum lift coefficient. At CLmax ${evaluation.result.clMax}, true stall speed is ${fmt(designY, 1)} ${speedUnit}.`}
                  x={xDomain}
                  y={yDomain}
                  xLabel="Maximum lift coefficient, CLmax"
                  yLabel={`True stall speed, ${speedUnit}`}
                  ground="#FDFCFA"
                  series={[
                    { label: "True (TAS)", main: true, points: curve },
                  ]}
                  point={{
                    at: [evaluation.result.clMax, designY],
                    label: `${fmt(designY, 1)} ${speedUnit}`,
                  }}
                />
              );
            })()}
      </section>
    </>
  ) : (
    <UnresolvedResultsPanel
      title="Stall speed, air density, and sensitivity chart"
      waitingFor="True stall speed, equivalent stall speed, ISA air density, and the altitude/CLmax curves appear once all required inputs are valid."
      missingLabels={evaluation.missingFields.map(
        (field) => FIELD_LABELS[units][field]
      )}
    />
  );

  return (
    <CalculatorShell
      currentId="stall-speed"
      title="Aircraft stall speed calculator"
      lead="Compute true and equivalent stall speed from wing loading, maximum lift coefficient, and ISA altitude, and inspect how altitude or high-lift flaps shift stall speed."
      exampleLabel={STALL_SPEED_WORKED_EXAMPLE[units].label}
      onLoadExample={() => setInputs(STALL_SPEED_WORKED_EXAMPLE[units].inputs)}
      onClear={() => setInputs(EMPTY_STALL_SPEED_INPUTS)}
      hasAnyInput={hasAnyInput}
      controls={controls}
      results={results}
      equations={
        <>
          <FormulaBlock
            label="Steady 1g level-flight stall speed"
            tex="V_s = \sqrt{\frac{2\,(W/S)}{\rho\,C_{L,\max}}}"
          />
          <FormulaBlock
            label="ISA troposphere air density (h ≤ 36,089 ft)"
            tex="\rho(h) = \rho_0 \left(1 - 6.8756 \times 10^{-6}\,h_{\text{ft}}\right)^{4.2561}"
          />
          <p className="m-0 text-[14px] text-ink-body">
            Above the tropopause (36,089–65,617 ft), density decays
            exponentially in the isothermal lower stratosphere. Equivalent stall
            speed evaluates the same equation at sea-level standard density (ρ₀
            = 0.002378 slug/ft³ = 1.225 kg/m³).
          </p>
        </>
      }
      citations={[
        "Gudmundsson, S., General Aviation Aircraft Design: Applied Methods and Procedures, Butterworth-Heinemann, Chapter 3 & Appendix A, Eq. (A-4), p. 988.",
        "Raymer, D. P., Aircraft Design: A Conceptual Approach, 6th ed., AIAA, Chapter 5 (Stall Speed Wing Loading) & Appendix B, Table B.1, p. 964.",
        "ISO 2533:1975, Standard Atmosphere.",
      ]}
    />
  );
}
