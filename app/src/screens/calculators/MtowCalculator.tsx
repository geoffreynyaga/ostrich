import { useMemo, useState } from "react";

import { WeightChart } from "../../components/chart/WeightChart";
import { PAGE_FOCUS } from "../../components/pageButton";
import {
  AIRCRAFT_TYPE_CATALOG,
  getAircraftCategoryMeta,
  getEmptyWeightConstants,
} from "../../data/aircraftTypes";
import {
  BAGGAGE_PER_PASSENGER_LB,
  CREW_WEIGHT_LB,
  KG_PER_LB,
  PASSENGER_WEIGHT_LB,
} from "../../domain/constants";
import {
  AdvisoryWarningsList,
  CalculatorField,
  CalculatorShell,
  FormulaBlock,
  UnresolvedResultsPanel,
} from "./CalculatorShell";
import {
  EMPTY_MTOW_CALC_INPUTS,
  evaluateMtowCalculator,
  MTOW_WORKED_EXAMPLE,
  type MtowCalcField,
  type MtowCalcInputs,
} from "./validation";

const FIELD_LABELS: Record<MtowCalcField, string> = {
  aircraftType: "Aircraft category",
  crew: "Crew count",
  pax: "Passenger count",
  payloadLb: "Extra payload (lb)",
  rangeKm: "Design range (km)",
  altitudeFt: "Cruise altitude (ft)",
  aspectRatio: "Aspect ratio",
  ldMax: "Maximum lift-to-drag ratio (L/D max)",
  propellerEfficiency: "Propeller efficiency",
  cruiseSpeedKnots: "Cruise speed (kt)",
  sfc: "Specific fuel consumption",
};

const fmtWhole = (value: number) =>
  Math.round(value).toLocaleString("en-US");

const fmtPct = (fraction: number) => `${(fraction * 100).toFixed(1)}%`;

export default function MtowCalculator() {
  const [inputs, setInputs] = useState<MtowCalcInputs>(EMPTY_MTOW_CALC_INPUTS);

  const evaluation = useMemo(() => evaluateMtowCalculator(inputs), [inputs]);

  const categorySelected = getEmptyWeightConstants(inputs.aircraftType) !== null;
  const propulsion = categorySelected
    ? getAircraftCategoryMeta(inputs.aircraftType).propulsion
    : null;

  const hasAnyInput = Object.values(inputs).some((v) => v.trim() !== "");

  const controls = (
    <>
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="mtow-category"
          className="text-[14px] font-medium text-ink"
        >
          Aircraft category
          <span className="ml-1 text-[13px] font-normal text-ink-muted">
            (required)
          </span>
        </label>
        <select
          id="mtow-category"
          value={inputs.aircraftType}
          onChange={(event) =>
            setInputs((prev) => ({
              ...prev,
              aircraftType: event.target.value,
            }))
          }
          aria-required="true"
          className={`min-h-[40px] w-full rounded-md bg-studio-canvas px-3 text-[15px] text-ink ${PAGE_FOCUS}`}
        >
          <option value="">Select an aircraft category</option>
          {AIRCRAFT_TYPE_CATALOG.map((cat) => (
            <option key={cat.value} value={cat.value}>
              {cat.group} — {cat.label}
            </option>
          ))}
        </select>
        <p className="m-0 text-[13px] text-ink-muted">
          Sets the Raymer Table 3.1 empty-weight regression constants (A, C) and
          propulsion model.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <CalculatorField
          id="mtow-crew"
          label="Crew"
          unit={`${CREW_WEIGHT_LB} lb ea`}
          inputMode="numeric"
          value={inputs.crew}
          onChange={(crew) => setInputs((prev) => ({ ...prev, crew }))}
          error={evaluation.ok ? undefined : evaluation.fieldErrors.crew}
        />
        <CalculatorField
          id="mtow-pax"
          label="Passengers"
          unit={`${PASSENGER_WEIGHT_LB + BAGGAGE_PER_PASSENGER_LB} lb ea`}
          inputMode="numeric"
          value={inputs.pax}
          onChange={(pax) => setInputs((prev) => ({ ...prev, pax }))}
          error={evaluation.ok ? undefined : evaluation.fieldErrors.pax}
        />
      </div>

      <CalculatorField
        id="mtow-payload"
        label="Extra payload / cargo"
        unit="lb"
        value={inputs.payloadLb}
        onChange={(payloadLb) => setInputs((prev) => ({ ...prev, payloadLb }))}
        error={evaluation.ok ? undefined : evaluation.fieldErrors.payloadLb}
        help="Additional payload beyond standard passengers and 50 lb baggage each (enter 0 if none)."
      />

      <CalculatorField
        id="mtow-range"
        label="Design range"
        unit="km"
        value={inputs.rangeKm}
        onChange={(rangeKm) => setInputs((prev) => ({ ...prev, rangeKm }))}
        error={evaluation.ok ? undefined : evaluation.fieldErrors.rangeKm}
      />

      <CalculatorField
        id="mtow-altitude"
        label="Cruise altitude"
        unit="ft"
        value={inputs.altitudeFt}
        onChange={(altitudeFt) =>
          setInputs((prev) => ({ ...prev, altitudeFt }))
        }
        error={evaluation.ok ? undefined : evaluation.fieldErrors.altitudeFt}
      />

      <div className="grid grid-cols-2 gap-3">
        <CalculatorField
          id="mtow-ar"
          label="Aspect ratio"
          unit="—"
          value={inputs.aspectRatio}
          onChange={(aspectRatio) =>
            setInputs((prev) => ({ ...prev, aspectRatio }))
          }
          error={evaluation.ok ? undefined : evaluation.fieldErrors.aspectRatio}
        />
        <CalculatorField
          id="mtow-ldmax"
          label="Max L/D"
          unit="—"
          value={inputs.ldMax}
          onChange={(ldMax) => setInputs((prev) => ({ ...prev, ldMax }))}
          error={evaluation.ok ? undefined : evaluation.fieldErrors.ldMax}
        />
      </div>

      {propulsion === "piston" || propulsion === "turboprop" ? (
        <div className="grid grid-cols-2 gap-3">
          <CalculatorField
            id="mtow-eta"
            label="Prop efficiency"
            unit="0–1"
            value={inputs.propellerEfficiency}
            onChange={(propellerEfficiency) =>
              setInputs((prev) => ({ ...prev, propellerEfficiency }))
            }
            error={
              evaluation.ok
                ? undefined
                : evaluation.fieldErrors.propellerEfficiency
            }
          />
          <CalculatorField
            id="mtow-sfc"
            label="Cruise SFC"
            unit="lb/hr/bhp"
            value={inputs.sfc}
            onChange={(sfc) => setInputs((prev) => ({ ...prev, sfc }))}
            error={evaluation.ok ? undefined : evaluation.fieldErrors.sfc}
          />
        </div>
      ) : null}

      {propulsion === "jet" ? (
        <div className="grid grid-cols-2 gap-3">
          <CalculatorField
            id="mtow-cruise-speed"
            label="Cruise speed"
            unit="kt"
            value={inputs.cruiseSpeedKnots}
            onChange={(cruiseSpeedKnots) =>
              setInputs((prev) => ({ ...prev, cruiseSpeedKnots }))
            }
            error={
              evaluation.ok
                ? undefined
                : evaluation.fieldErrors.cruiseSpeedKnots
            }
          />
          <CalculatorField
            id="mtow-sfc"
            label="Cruise TSFC"
            unit="1/hr"
            value={inputs.sfc}
            onChange={(sfc) => setInputs((prev) => ({ ...prev, sfc }))}
            error={evaluation.ok ? undefined : evaluation.fieldErrors.sfc}
          />
        </div>
      ) : null}

      {propulsion === "unpowered" ? (
        <p className="m-0 rounded-md bg-studio-canvas px-3 py-2 text-[13px] text-ink-body">
          Unpowered sailplanes carry zero fuel; MTOW closes from crew,
          passengers, payload, and the empty-weight regression alone.
        </p>
      ) : null}
    </>
  );

  const results = evaluation.ok ? (
    <>
      <section
        aria-label="MTOW sizing results"
        className="flex flex-col gap-5 rounded-lg bg-studio-panel p-6"
      >
        <div>
          <h2 className="m-0 text-[22px] font-semibold leading-[1.25] tracking-[-0.015em] text-ink">
            Estimated MTOW is {fmtWhole(evaluation.result.averageMtowLb)} lb (
            {fmtWhole(evaluation.result.averageMtowKg)} kg)
          </h2>
          <p className="m-0 pt-1.5 text-[15px] text-ink-body">
            Mean converged takeoff weight across Raymer, Gudmundsson, Roskam,
            and Sadraey mission-segment models.
          </p>
        </div>

        <dl className="m-0 grid gap-4 border-t border-studio-fill pt-4 sm:grid-cols-3">
          <div>
            <dt className="text-[13px] text-ink-muted">
              Payload & crew (useful load)
            </dt>
            <dd className="m-0 pt-1 text-[20px] font-semibold text-ink">
              {fmtWhole(evaluation.result.usefulLoadLb)} lb
            </dd>
            <span className="text-[13px] text-ink-muted">
              {fmtWhole(evaluation.result.usefulLoadLb * KG_PER_LB)} kg (
              {fmtPct(
                evaluation.result.usefulLoadLb /
                  evaluation.result.averageMtowLb
              )}
              )
            </span>
          </div>
          <div>
            <dt className="text-[13px] text-ink-muted">
              Estimated fuel weight
            </dt>
            <dd className="m-0 pt-1 text-[20px] font-semibold text-ink">
              {fmtWhole(evaluation.result.averageFuelLb)} lb
            </dd>
            <span className="text-[13px] text-ink-muted">
              {fmtWhole(evaluation.result.averageFuelLb * KG_PER_LB)} kg (
              {fmtPct(
                evaluation.result.averageFuelLb /
                  evaluation.result.averageMtowLb
              )}
              )
            </span>
          </div>
          <div>
            <dt className="text-[13px] text-ink-muted">
              Estimated empty weight
            </dt>
            <dd className="m-0 pt-1 text-[20px] font-semibold text-ink">
              {fmtWhole(evaluation.result.averageEmptyLb)} lb
            </dd>
            <span className="text-[13px] text-ink-muted">
              {fmtWhole(evaluation.result.averageEmptyLb * KG_PER_LB)} kg (
              {fmtPct(
                evaluation.result.averageEmptyLb /
                  evaluation.result.averageMtowLb
              )}
              )
            </span>
          </div>
        </dl>

        {/* Weight breakdown bar */}
        <div className="flex flex-col gap-2 border-t border-studio-fill pt-4">
          <div className="flex justify-between text-[13px] text-ink-muted">
            <span>Weight breakdown share</span>
            <span>100% of MTOW</span>
          </div>
          <div
            role="img"
            aria-label={`Weight breakdown: ${fmtPct(
              evaluation.result.usefulLoadLb / evaluation.result.averageMtowLb
            )} payload and crew, ${fmtPct(
              evaluation.result.averageFuelLb / evaluation.result.averageMtowLb
            )} fuel, ${fmtPct(
              evaluation.result.averageEmptyLb / evaluation.result.averageMtowLb
            )} empty structure.`}
            className="flex h-4 w-full overflow-hidden rounded-[4px] bg-studio-fill"
          >
            <div
              className="h-full bg-[#3F9C7C]"
              style={{
                width: `${
                  (evaluation.result.usefulLoadLb /
                    evaluation.result.averageMtowLb) *
                  100
                }%`,
              }}
            />
            <div
              className="h-full bg-[#DC8A1F]"
              style={{
                width: `${
                  (evaluation.result.averageFuelLb /
                    evaluation.result.averageMtowLb) *
                  100
                }%`,
              }}
            />
            <div
              className="h-full bg-ink"
              style={{
                width: `${
                  (evaluation.result.averageEmptyLb /
                    evaluation.result.averageMtowLb) *
                  100
                }%`,
              }}
            />
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ink-body">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#3F9C7C]" />
              Payload & crew
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#DC8A1F]" />
              Fuel
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-ink" />
              Empty structure
            </span>
          </div>
        </div>
      </section>

      <AdvisoryWarningsList warnings={evaluation.warnings} />

      <section
        aria-label="Method comparison table"
        className="flex flex-col gap-3 rounded-lg bg-studio-panel p-6"
      >
        <h3 className="m-0 text-[18px] font-semibold text-ink">
          Comparison across four textbook methods
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[14px]">
            <thead>
              <tr className="border-b border-studio-fill text-[13px] text-ink-muted">
                <th scope="col" className="py-2 pr-4 font-medium">
                  Method
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  MTOW (lb)
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  MTOW (kg)
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Empty (lb)
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Fuel (lb)
                </th>
                <th scope="col" className="py-2 pl-3 text-right font-medium">
                  We / W0
                </th>
              </tr>
            </thead>
            <tbody>
              {evaluation.result.methods.map((method) => (
                <tr
                  key={method.id}
                  className="border-b border-studio-fill last:border-b-0"
                >
                  <td className="py-2 pr-4 font-medium text-ink">
                    {method.name}
                  </td>
                  <td className="px-3 py-2 text-right font-medium text-ink">
                    {fmtWhole(method.mtowLb)}
                  </td>
                  <td className="px-3 py-2 text-right text-ink-body">
                    {fmtWhole(method.mtowKg)}
                  </td>
                  <td className="px-3 py-2 text-right text-ink-body">
                    {fmtWhole(method.emptyLb)}
                  </td>
                  <td className="px-3 py-2 text-right text-ink-body">
                    {fmtWhole(method.fuelLb)}
                  </td>
                  <td className="py-2 pl-3 text-right text-ink-body">
                    {fmtPct(method.emptyFraction)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section
        aria-label="MTOW convergence chart"
        className="flex flex-col gap-3 rounded-lg bg-studio-panel p-6"
      >
        <div>
          <h3 className="m-0 text-[18px] font-semibold text-ink">
            Iterative weight convergence
          </h3>
          <p className="m-0 pt-1 text-[14px] text-ink-body">
            Each curve solves W₀ from a guessed takeoff weight; the converged
            solution lies where the curve crosses the diagonal line.
          </p>
        </div>
        <WeightChart
          chosen="Raymer"
          ground="#FDFCFA"
          guesses={evaluation.result.wtoGuess}
          methods={evaluation.result.methods.map((method, index) => ({
            name: method.name,
            weight: method.mtowLb,
            curve: method.curve,
            dash: [undefined, "6 5", "2 4", "10 4 2 4"][index],
          }))}
        />
      </section>
    </>
  ) : (
    <UnresolvedResultsPanel
      title="MTOW estimate, weight breakdown, and convergence chart"
      waitingFor="Converged takeoff weight, payload/fuel/empty breakdown, and the four-method convergence chart appear once you select a category and fill all required mission parameters."
      missingLabels={evaluation.missingFields.map(
        (field) => FIELD_LABELS[field]
      )}
      formError={evaluation.formError}
    />
  );

  return (
    <CalculatorShell
      currentId="mtow"
      title="Aircraft MTOW calculator"
      lead="Estimate maximum takeoff weight iteratively using the Breguet range equation and empty-weight regressions across Raymer, Gudmundsson, Roskam, and Sadraey methods."
      exampleLabel={MTOW_WORKED_EXAMPLE.label}
      onLoadExample={() => setInputs(MTOW_WORKED_EXAMPLE.inputs)}
      onClear={() => setInputs(EMPTY_MTOW_CALC_INPUTS)}
      hasAnyInput={hasAnyInput}
      controls={controls}
      results={results}
      equations={
        <>
          <FormulaBlock
            label="Iterative takeoff weight equation"
            tex="W_0 = \frac{W_{\text{crew}} + W_{\text{payload}}}{1 - (W_f/W_0) - A\,W_0^C}"
          />
          <FormulaBlock
            label="Propeller Breguet cruise weight fraction"
            tex="\frac{W_4}{W_3} = \exp\!\left(-\frac{R\,c_{\text{bhp}}}{\eta_p\,(L/D)_{\max}}\right)"
          />
          <p className="m-0 text-[14px] text-ink-body">
            Standard occupant weights follow Ostrich sizing conventions: 200 lb
            per crew member, 180 lb per passenger, and 50 lb baggage per
            passenger, plus any extra cargo payload.
          </p>
        </>
      }
      citations={[
        "Raymer, D. P., Aircraft Design: A Conceptual Approach, 6th ed., AIAA, Chapter 3, Table 3.1, Tables 3.2–3.4, Eqs. (3.6), (3.10), (3.13), pp. 30–41.",
        "Gudmundsson, S., General Aviation Aircraft Design: Applied Methods and Procedures, Butterworth-Heinemann, Chapter 6 (Weight Estimation).",
        "Roskam, J., Airplane Design, Part I: Preliminary Sizing of Airplanes, DARcorporation.",
        "Sadraey, M. H., Aircraft Design: A Systems Engineering Approach, Wiley, Chapter 4, Eqs. (4.14), (4.16), (4.18), pp. 105–106.",
      ]}
    />
  );
}
