import { useMemo, useState } from "react";

import {
  LineChart,
  niceDomain,
  type Point,
  type Series,
} from "../../../components/chart/LineChart";
import { CHOICE_OPTION, CHOICE_TRACK } from "../../../components/choiceOption";
import { PAGE_FOCUS } from "../../../components/pageButton";
import tokens from "../../../design-tokens";
import {
  computeVtolHoverGuide,
  VTOL_HOVER_PRESETS,
  type VtolHoverGuideInputs,
} from "../guideCompute";

type VtolPresetKey = keyof typeof VTOL_HOVER_PRESETS;
type VtolFormState = Record<keyof VtolHoverGuideInputs, string>;

function toFormState(inputs: VtolHoverGuideInputs): VtolFormState {
  return {
    massKg: String(inputs.massKg),
    altitudeM: String(inputs.altitudeM),
    rotorCount: String(inputs.rotorCount),
    rotorDiameterMm: String(inputs.rotorDiameterMm),
    figureOfMeritPct: String(inputs.figureOfMeritPct),
    driveEfficiencyPct: String(inputs.driveEfficiencyPct),
    packEfficiencyPct: String(inputs.packEfficiencyPct),
    hoverDurationS: String(inputs.hoverDurationS),
    auxiliaryPowerW: String(inputs.auxiliaryPowerW),
    thrustToWeightTarget: String(inputs.thrustToWeightTarget),
  };
}

function parseForm(form: VtolFormState): VtolHoverGuideInputs | null {
  const entries = Object.entries(form) as [keyof VtolHoverGuideInputs, string][];
  const parsed = {} as VtolHoverGuideInputs;
  for (const [key, raw] of entries) {
    if (raw.trim() === "") return null;
    const value = Number(raw);
    if (!Number.isFinite(value)) return null;
    parsed[key] = value;
  }
  return parsed;
}

const fmt = (value: number, digits = 1) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

export default function VtolHoverGuideCalculator() {
  const [preset, setPreset] = useState<VtolPresetKey>("survey");
  const [form, setForm] = useState<VtolFormState>(() =>
    toFormState(VTOL_HOVER_PRESETS.survey.inputs)
  );

  const selectPreset = (next: VtolPresetKey) => {
    setPreset(next);
    setForm(toFormState(VTOL_HOVER_PRESETS[next].inputs));
  };

  const result = useMemo(() => {
    const parsed = parseForm(form);
    return parsed ? computeVtolHoverGuide(parsed) : null;
  }, [form]);

  const chartData = useMemo(() => {
    if (!result) return null;
    const points: Point[] = result.diameterCurve.map((p) => [
      p.diameterMm,
      p.busPowerW,
    ]);
    const minY = Math.min(...points.map(([, y]) => y));
    const maxY = Math.max(...points.map(([, y]) => y));
    const series: Series[] = [
      {
        label: "Electrical hover bus power",
        points,
        main: true,
        color: tokens.colors.ink.DEFAULT,
      },
    ];
    return {
      xDomain: niceDomain(points[0][0], points[points.length - 1][0], 6),
      yDomain: niceDomain(Math.max(0, minY * 0.85), maxY * 1.05, 6),
      series,
    };
  }, [result]);

  return (
    <section
      aria-labelledby="vtol-calculator-heading"
      className="flex flex-col gap-5 rounded-lg bg-studio-panel p-6 sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2
            id="vtol-calculator-heading"
            className="m-0 text-[20px] font-semibold leading-[1.25] tracking-[-0.01em] text-ink"
          >
            Interactive VTOL UAV hover power and disc-loading calculator
          </h2>
          <p className="m-0 pt-1.5 text-[14px] text-ink-body">
            Calculate actuator-disc induced velocity, disc loading, Figure of
            Merit shaft and electrical bus power, hover energy, and 4-rotor vs.
            8-rotor equal-disc-area rotor diameters.
          </p>
        </div>
        <div
          role="group"
          aria-label="VTOL hover preset"
          className={`flex gap-[3px] rounded-md p-[3px] ${CHOICE_TRACK}`}
        >
          {(Object.keys(VTOL_HOVER_PRESETS) as VtolPresetKey[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={preset === key}
              onClick={() => selectPreset(key)}
              className={`min-h-[34px] rounded-[5px] px-3 text-[13px] font-medium transition-colors ${PAGE_FOCUS} ${CHOICE_OPTION}`}
            >
              {VTOL_HOVER_PRESETS[key].label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
        {(
          [
            ["massKg", "Takeoff mass", "kg"],
            ["altitudeM", "Launch altitude (ISA)", "m"],
            ["rotorCount", "Lift rotor count", "rotors"],
            ["rotorDiameterMm", "Rotor diameter", "mm"],
            ["figureOfMeritPct", "Figure of Merit FM", "%"],
            ["driveEfficiencyPct", "Motor + ESC efficiency", "%"],
            ["packEfficiencyPct", "Battery discharge eff.", "%"],
            ["hoverDurationS", "Total hover duration", "s"],
            ["auxiliaryPowerW", "Avionics power", "W"],
            ["thrustToWeightTarget", "Peak T/W margin", "ratio"],
          ] as const
        ).map(([key, label, unit]) => (
          <div key={key} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor={`vtol-${key}`}
                className="text-[13px] font-medium text-ink"
              >
                {label}
              </label>
              <span className="text-[12px] text-ink-muted">{unit}</span>
            </div>
            <input
              id={`vtol-${key}`}
              type="text"
              inputMode="decimal"
              value={form[key]}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, [key]: event.target.value }))
              }
              className={`min-h-[38px] w-full rounded-md bg-studio-canvas px-3 text-right text-[14px] text-ink ${PAGE_FOCUS}`}
            />
          </div>
        ))}
      </div>

      {!result || !chartData ? (
        <p
          role="alert"
          className="m-0 rounded-md bg-accent-wash px-3.5 py-2.5 text-[14px] text-accent-dark"
        >
          Enter positive takeoff mass, rotor count ≥ 3, rotor diameter,
          efficiencies between 0 and 100%, and launch altitude between 0 and
          11,000 m.
        </p>
      ) : (
        <div className="flex flex-col gap-5 pt-1">
          <div
            aria-label="VTOL hover sizing summary"
            className="rounded-md bg-studio-canvas p-4 sm:p-5"
          >
            <dl className="m-0 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-[12px] text-ink-muted">
                  Electrical hover power
                </dt>
                <dd className="m-0 pt-0.5 text-[22px] font-semibold text-ink">
                  {fmt(result.electricalBusPowerW, 0)} W
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-ink-muted">
                  Hover battery energy
                </dt>
                <dd className="m-0 pt-0.5 text-[20px] font-semibold text-ink">
                  {fmt(result.hoverEnergyWh, 1)} Wh
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-ink-muted">Disc loading</dt>
                <dd className="m-0 pt-0.5 text-[16px] font-semibold text-ink">
                  {fmt(result.discLoadingNM2, 1)} N/m² (
                  {fmt(result.discLoadingKgM2, 1)} kg/m²)
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-ink-muted">
                  Induced / far-wake velocity
                </dt>
                <dd className="m-0 pt-0.5 text-[16px] font-semibold text-ink">
                  {fmt(result.inducedVelocityMps, 1)} /{" "}
                  {fmt(result.farWakeVelocityMps, 1)} m/s
                </dd>
              </div>
            </dl>

            <dl className="m-0 mt-4 grid gap-3 border-t border-studio-fill pt-3 text-[13px] sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-ink-muted">Ideal / shaft hover power</dt>
                <dd className="m-0 font-medium text-ink">
                  {fmt(result.idealPowerW, 0)} W / {fmt(result.shaftPowerW, 0)} W
                </dd>
              </div>
              <div>
                <dt className="text-ink-muted">Per-rotor hover / peak thrust</dt>
                <dd className="m-0 font-medium text-ink">
                  {fmt(result.perRotorHoverKg, 2)} kgf /{" "}
                  {fmt(result.perRotorMaxKg, 2)} kgf
                </dd>
              </div>
              <div>
                <dt className="text-ink-muted">Air density (ISA)</dt>
                <dd className="m-0 font-medium text-ink">
                  {fmt(result.densityKgM3, 3)} kg/m³
                </dd>
              </div>
              <div>
                <dt className="text-ink-muted">
                  Equal-disc-area 4 vs. 8 rotors
                </dt>
                <dd className="m-0 font-medium text-ink">
                  4× {fmt(result.equivalentFourRotorMm, 0)} mm · 8×{" "}
                  {fmt(result.equivalentEightRotorMm, 0)} mm
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-md bg-studio-canvas p-3">
            <LineChart
              label={`Electrical hover power versus rotor diameter showing ${fmt(result.electricalBusPowerW, 0)} W at ${form.rotorDiameterMm} mm`}
              x={chartData.xDomain}
              y={chartData.yDomain}
              xLabel="Lift rotor diameter (mm)"
              yLabel="Electrical hover power (W)"
              series={chartData.series}
              point={{
                at: [Number(form.rotorDiameterMm), result.electricalBusPowerW],
                label: `${form.rotorDiameterMm} mm · ${fmt(result.electricalBusPowerW, 0)} W`,
              }}
              ground={tokens.colors.studio.canvas}
            />
          </div>
        </div>
      )}
    </section>
  );
}
