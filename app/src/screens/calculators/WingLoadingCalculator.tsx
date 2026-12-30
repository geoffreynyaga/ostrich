import { useMemo, useState } from "react";

import { LineChart, niceDomain } from "../../components/chart/LineChart";
import { CHOICE_OPTION, CHOICE_TRACK } from "../../components/choiceOption";
import { PAGE_FOCUS } from "../../components/pageButton";
import {
  AIRCRAFT_CATEGORY_META,
  AIRCRAFT_TYPE_CATALOG,
} from "../../data/aircraftTypes";
import { FT2_PER_M2, KG_PER_LB } from "../../domain/constants";
import {
  AdvisoryWarningsList,
  CalculatorField,
  CalculatorShell,
  FormulaBlock,
  UnresolvedResultsPanel,
} from "./CalculatorShell";
import {
  convertWingLoadingInputs,
  EMPTY_WING_LOADING_INPUTS,
  evaluateWingLoading,
  WING_LOADING_WORKED_EXAMPLE,
  type UnitSystem,
  type WingLoadingField,
  type WingLoadingInputs,
} from "./validation";

const FIELD_LABELS: Record<UnitSystem, Record<WingLoadingField, string>> = {
  imperial: {
    weight: "Aircraft weight (lb)",
    wingArea: "Wing reference area (ft²)",
  },
  metric: {
    weight: "Aircraft mass (kg)",
    wingArea: "Wing reference area (m²)",
  },
};

const REFERENCE_CATEGORIES = AIRCRAFT_TYPE_CATALOG.flatMap((entry) => {
  const typical = AIRCRAFT_CATEGORY_META[entry.value]?.typicalWingLoadingLbFt2;
  if (typical === null || typical === undefined) return [];
  return [
    {
      value: entry.value,
      label: `${entry.group}: ${entry.label}`,
      lbFt2: typical,
      kgM2: typical * KG_PER_LB * FT2_PER_M2,
    },
  ];
});

const fmt = (value: number, digits = 2) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

export default function WingLoadingCalculator() {
  const [units, setUnits] = useState<UnitSystem>("imperial");
  const [inputs, setInputs] = useState<WingLoadingInputs>(
    EMPTY_WING_LOADING_INPUTS
  );

  const evaluation = useMemo(
    () => evaluateWingLoading(inputs, units),
    [inputs, units]
  );

  const switchUnits = (next: UnitSystem) => {
    if (next === units) return;
    setInputs((current) => convertWingLoadingInputs(current, units, next));
    setUnits(next);
  };

  const hasAnyInput =
    inputs.weight.trim() !== "" || inputs.wingArea.trim() !== "";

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
              ["imperial", "Imperial (lb, ft²)"],
              ["metric", "Metric (kg, m²)"],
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
        id="wing-loading-weight"
        label={units === "imperial" ? "Aircraft weight" : "Aircraft mass"}
        unit={units === "imperial" ? "lb" : "kg"}
        value={inputs.weight}
        onChange={(weight) => setInputs((prev) => ({ ...prev, weight }))}
        error={evaluation.ok ? undefined : evaluation.fieldErrors.weight}
        help="Gross takeoff weight or flight mass used to load the wing."
      />

      <CalculatorField
        id="wing-loading-area"
        label="Wing reference area"
        unit={units === "imperial" ? "ft²" : "m²"}
        value={inputs.wingArea}
        onChange={(wingArea) => setInputs((prev) => ({ ...prev, wingArea }))}
        error={evaluation.ok ? undefined : evaluation.fieldErrors.wingArea}
        help="Planform reference wing area S, including the carry-through section."
      />
    </>
  );

  const results = evaluation.ok ? (
    <>
      <section
        aria-label="Wing loading results"
        className="flex flex-col gap-5 rounded-lg bg-studio-panel p-6"
      >
        <div>
          <h2 className="m-0 text-[22px] font-semibold leading-[1.25] tracking-[-0.015em] text-ink">
            Wing loading is{" "}
            {units === "imperial"
              ? `${fmt(evaluation.result.wingLoadingLbFt2, 2)} lb/ft²`
              : `${fmt(evaluation.result.wingLoadingKgM2, 1)} kg/m²`}
          </h2>
          <p className="m-0 pt-1.5 text-[15px] text-ink-body">
            Closest typical category: {evaluation.result.closestCategory.label}{" "}
            ({evaluation.result.closestCategory.typicalLbFt2} lb/ft²).
          </p>
        </div>

        <dl className="m-0 grid gap-4 border-t border-studio-fill pt-4 sm:grid-cols-3">
          <div>
            <dt className="text-[13px] text-ink-muted">Imperial loading</dt>
            <dd className="m-0 pt-1 text-[20px] font-semibold text-ink">
              {fmt(evaluation.result.wingLoadingLbFt2, 2)} lb/ft²
            </dd>
          </div>
          <div>
            <dt className="text-[13px] text-ink-muted">Metric mass loading</dt>
            <dd className="m-0 pt-1 text-[20px] font-semibold text-ink">
              {fmt(evaluation.result.wingLoadingKgM2, 1)} kg/m²
            </dd>
          </div>
          <div>
            <dt className="text-[13px] text-ink-muted">Force loading (SI)</dt>
            <dd className="m-0 pt-1 text-[20px] font-semibold text-ink">
              {fmt(evaluation.result.wingLoadingNM2, 0)} N/m²
            </dd>
          </div>
        </dl>

        <dl className="m-0 grid gap-3 border-t border-studio-fill pt-4 text-[14px] sm:grid-cols-2">
          <div className="flex justify-between gap-3">
            <dt className="text-ink-muted">Weight / mass</dt>
            <dd className="m-0 font-medium text-ink">
              {fmt(evaluation.result.weightLb, 1)} lb (
              {fmt(evaluation.result.massKg, 1)} kg)
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-ink-muted">Wing reference area</dt>
            <dd className="m-0 font-medium text-ink">
              {fmt(evaluation.result.wingAreaFt2, 2)} ft² (
              {fmt(evaluation.result.wingAreaM2, 2)} m²)
            </dd>
          </div>
        </dl>
      </section>

      <AdvisoryWarningsList warnings={evaluation.warnings} />

      <section
        aria-label="Wing loading versus wing area chart"
        className="flex flex-col gap-3 rounded-lg bg-studio-panel p-6"
      >
        <div>
          <h3 className="m-0 text-[18px] font-semibold text-ink">
            Wing loading vs wing area at constant weight
          </h3>
          <p className="m-0 pt-1 text-[14px] text-ink-body">
            Increasing wing area reduces wing loading inversely for the same
            aircraft weight.
          </p>
        </div>
        {(() => {
          const pts = evaluation.result.curve;
          const xDomain = niceDomain(pts[0][0], pts[pts.length - 1][0], 6);
          const ys = pts.map(([, y]) => y);
          const yDomain = niceDomain(0, Math.max(...ys) * 1.05, 5);
          const designX =
            units === "imperial"
              ? evaluation.result.wingAreaFt2
              : evaluation.result.wingAreaM2;
          const designY =
            units === "imperial"
              ? evaluation.result.wingLoadingLbFt2
              : evaluation.result.wingLoadingKgM2;
          const unitLabel = units === "imperial" ? "lb/ft²" : "kg/m²";
          const areaUnit = units === "imperial" ? "ft²" : "m²";
          return (
            <LineChart
              label={`Wing loading versus wing area curve. At ${fmt(designX, 1)} ${areaUnit}, wing loading is ${fmt(designY, 1)} ${unitLabel}.`}
              x={xDomain}
              y={yDomain}
              xLabel={`Wing area, ${areaUnit}`}
              yLabel={`Wing loading, ${unitLabel}`}
              ground="#FDFCFA"
              series={[
                {
                  label: "W/S curve",
                  main: true,
                  points: pts,
                },
              ]}
              point={{
                at: [designX, designY],
                label: `${fmt(designY, 1)} ${unitLabel}`,
              }}
            />
          );
        })()}
      </section>

      <section
        aria-label="Typical wing loading by aircraft category"
        className="flex flex-col gap-3 rounded-lg bg-studio-panel p-6"
      >
        <h3 className="m-0 text-[18px] font-semibold text-ink">
          Typical takeoff wing loading by aircraft category
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[14px]">
            <thead>
              <tr className="border-b border-studio-fill text-[13px] text-ink-muted">
                <th scope="col" className="py-2 pr-4 font-medium">
                  Category
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Typical (lb/ft²)
                </th>
                <th scope="col" className="py-2 pl-3 text-right font-medium">
                  Typical (kg/m²)
                </th>
              </tr>
            </thead>
            <tbody>
              {REFERENCE_CATEGORIES.map((row) => (
                <tr
                  key={row.value}
                  className="border-b border-studio-fill last:border-b-0"
                >
                  <td className="py-2 pr-4 text-ink-body">{row.label}</td>
                  <td className="px-3 py-2 text-right font-medium text-ink">
                    {fmt(row.lbFt2, 0)}
                  </td>
                  <td className="py-2 pl-3 text-right text-ink-body">
                    {fmt(row.kgM2, 0)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  ) : (
    <UnresolvedResultsPanel
      title="Wing loading and sensitivity chart"
      waitingFor="Wing loading in lb/ft², kg/m², and N/m², plus the wing-area curve, appear once you enter valid values for weight and wing reference area."
      missingLabels={evaluation.missingFields.map(
        (field) => FIELD_LABELS[units][field]
      )}
    />
  );

  return (
    <CalculatorShell
      currentId="wing-loading"
      title="Aircraft wing loading calculator"
      lead="Calculate aircraft wing loading (W/S) in imperial and metric units, see how wing area shifts loading at fixed weight, and compare against published category values."
      exampleLabel={WING_LOADING_WORKED_EXAMPLE[units].label}
      onLoadExample={() => setInputs(WING_LOADING_WORKED_EXAMPLE[units].inputs)}
      onClear={() => setInputs(EMPTY_WING_LOADING_INPUTS)}
      hasAnyInput={hasAnyInput}
      controls={controls}
      results={results}
      equations={
        <>
          <FormulaBlock
            label="Definition of wing loading"
            tex="W/S = \frac{W}{S}"
          />
          <FormulaBlock
            label="Unit conversions"
            tex="1\;\text{lb/ft}^2 = 4.8824\;\text{kg/m}^2 = 47.880\;\text{N/m}^2"
          />
          <p className="m-0 text-[14px] text-ink-body">
            Where W is aircraft gross weight (lb or N) or mass (kg), and S is
            the wing planform reference area (ft² or m²). Standard gravity
            g = 9.8066 m/s² converts mass loading to force loading in N/m² (Pa).
          </p>
        </>
      }
      citations={[
        "Raymer, D. P., Aircraft Design: A Conceptual Approach, 6th ed., AIAA, Chapter 5, Table 5.5 (Typical Takeoff Wing Loading, p. 124).",
        "Gudmundsson, S., General Aviation Aircraft Design: Applied Methods and Procedures, Butterworth-Heinemann, Chapter 3 (Initial Sizing and Wing Loading).",
      ]}
    />
  );
}
