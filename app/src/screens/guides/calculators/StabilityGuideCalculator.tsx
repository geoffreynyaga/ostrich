import { useMemo, useState } from "react";

import { CHOICE_OPTION, CHOICE_TRACK } from "../../../components/choiceOption";
import { PAGE_FOCUS } from "../../../components/pageButton";
import {
  computeStabilityGuide,
  STABILITY_PRESETS,
  type StabilityGuideInputs,
} from "../guideCompute";

type StabilityPresetKey = keyof typeof STABILITY_PRESETS;
type StabilityFormState = Record<keyof StabilityGuideInputs, string>;

function toFormState(inputs: StabilityGuideInputs): StabilityFormState {
  return {
    acMac: String(inputs.acMac),
    cgMac: String(inputs.cgMac),
    wingSlopePerRad: String(inputs.wingSlopePerRad),
    tailSlopePerRad: String(inputs.tailSlopePerRad),
    aspectRatio: String(inputs.aspectRatio),
    tailVolumeHt: String(inputs.tailVolumeHt),
    tailEfficiency: String(inputs.tailEfficiency),
    fuselageCmAlpha: String(inputs.fuselageCmAlpha),
    massKg: String(inputs.massKg),
    wingAreaM2: String(inputs.wingAreaM2),
    meanChordM: String(inputs.meanChordM),
    fuselageLengthM: String(inputs.fuselageLengthM),
    cruiseSpeedMps: String(inputs.cruiseSpeedMps),
    cd0: String(inputs.cd0),
  };
}

function parseForm(form: StabilityFormState): StabilityGuideInputs | null {
  const entries = Object.entries(form) as [keyof StabilityGuideInputs, string][];
  const parsed = {} as StabilityGuideInputs;
  for (const [key, raw] of entries) {
    if (raw.trim() === "") return null;
    const value = Number(raw);
    if (!Number.isFinite(value)) return null;
    parsed[key] = value;
  }
  return parsed;
}

const fmt = (value: number, digits = 2) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

export default function StabilityGuideCalculator() {
  const [preset, setPreset] = useState<StabilityPresetKey>("gaStable");
  const [form, setForm] = useState<StabilityFormState>(() =>
    toFormState(STABILITY_PRESETS.gaStable.inputs)
  );

  const selectPreset = (next: StabilityPresetKey) => {
    setPreset(next);
    setForm(toFormState(STABILITY_PRESETS[next].inputs));
  };

  const result = useMemo(() => {
    const parsed = parseForm(form);
    return parsed ? computeStabilityGuide(parsed) : null;
  }, [form]);

  const stabilityHeadline = useMemo(() => {
    if (!result) return "";
    if (result.status === "unstable") {
      return `Statically unstable: CG is ${fmt(-result.staticMarginPct, 1)}% MAC aft of the neutral point`;
    }
    if (result.status === "marginal") {
      return `Marginally stable: static margin is ${fmt(result.staticMarginPct, 1)}% MAC`;
    }
    return `Statically stable: static margin is ${fmt(result.staticMarginPct, 1)}% MAC`;
  }, [result]);

  return (
    <section
      aria-labelledby="stability-calculator-heading"
      className="flex flex-col gap-5 rounded-lg bg-studio-panel p-6 sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2
            id="stability-calculator-heading"
            className="m-0 text-[20px] font-semibold leading-[1.25] tracking-[-0.01em] text-ink"
          >
            Interactive neutral point, static margin, and longitudinal modes
            calculator
          </h2>
          <p className="m-0 pt-1.5 text-[14px] text-ink-body">
            Compute the stick-fixed neutral point (Gudmundsson Eq. 11-26),
            static margin, and 4-state longitudinal eigenvalues (short period
            and phugoid) using Ostrich&apos;s linearised flight-dynamics solver.
          </p>
        </div>
        <div
          role="group"
          aria-label="Flight stability preset"
          className={`flex flex-wrap gap-[3px] rounded-md p-[3px] ${CHOICE_TRACK}`}
        >
          {(Object.keys(STABILITY_PRESETS) as StabilityPresetKey[]).map(
            (key) => (
              <button
                key={key}
                type="button"
                aria-pressed={preset === key}
                onClick={() => selectPreset(key)}
                className={`min-h-[34px] rounded-[5px] px-3 text-[13px] font-medium transition-colors ${PAGE_FOCUS} ${CHOICE_OPTION}`}
              >
                {STABILITY_PRESETS[key].label}
              </button>
            )
          )}
        </div>
      </div>

      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {(
          [
            ["acMac", "Wing AC (x_ac / c)", "MAC"],
            ["cgMac", "CG position (x_cg / c)", "MAC"],
            ["tailVolumeHt", "Horizontal tail volume VHT", "—"],
            ["tailEfficiency", "Tail dynamic pressure ηt", "—"],
            ["wingSlopePerRad", "Wing lift slope CLα,w", "/rad"],
            ["tailSlopePerRad", "Tail lift slope CLα,t", "/rad"],
            ["aspectRatio", "Wing aspect ratio AR", "—"],
            ["fuselageCmAlpha", "Fuselage Cmα,f", "/rad"],
            ["massKg", "Aircraft mass", "kg"],
            ["wingAreaM2", "Wing reference area S", "m²"],
            ["meanChordM", "Wing MAC c", "m"],
            ["fuselageLengthM", "Fuselage length", "m"],
            ["cruiseSpeedMps", "Cruise airspeed V", "m/s"],
            ["cd0", "Zero-lift drag CD,0", "—"],
          ] as const
        ).map(([key, label, unit]) => (
          <div key={key} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor={`stab-${key}`}
                className="text-[13px] font-medium text-ink"
              >
                {label}
              </label>
              <span className="text-[12px] text-ink-muted">{unit}</span>
            </div>
            <input
              id={`stab-${key}`}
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

      {!result ? (
        <p
          role="alert"
          className="m-0 rounded-md bg-accent-wash px-3.5 py-2.5 text-[14px] text-accent-dark"
        >
          Enter positive wing/tail lift slopes, aspect ratio, tail volume,
          efficiency, mass, geometry, cruise speed, and zero-lift drag to solve
          static and dynamic stability.
        </p>
      ) : (
        <div className="flex flex-col gap-5 pt-1">
          <div
            aria-label="Flight stability summary"
            className="rounded-md bg-studio-canvas p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3">
              <p className="m-0 text-[16px] font-semibold text-ink">
                {stabilityHeadline}
              </p>
              <span className="text-[13px] text-ink-muted">
                Cmα = {fmt(result.cmAlphaPerRad, 3)} /rad · dε/dα ={" "}
                {fmt(result.downwashDerivative, 3)}
              </span>
            </div>

            <dl className="m-0 grid gap-4 border-t border-studio-fill pt-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-[12px] text-ink-muted">Neutral point</dt>
                <dd className="m-0 pt-0.5 text-[18px] font-semibold text-ink">
                  {fmt(result.neutralPointMac * 100, 1)}% MAC
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-ink-muted">Static margin</dt>
                <dd className="m-0 pt-0.5 text-[18px] font-semibold text-ink">
                  {fmt(result.staticMarginPct, 1)}% MAC
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-ink-muted">Cruise trim CL</dt>
                <dd className="m-0 pt-0.5 text-[16px] font-semibold text-ink">
                  {fmt(result.trimCl, 3)}
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-ink-muted">
                  Pitch inertia Iyy (Raymer Table 16.1)
                </dt>
                <dd className="m-0 pt-0.5 text-[16px] font-semibold text-ink">
                  {fmt(result.pitchInertiaKgM2, 1)} kg·m²
                </dd>
              </div>
            </dl>
          </div>

          <div
            aria-label="Longitudinal dynamic modes"
            className="overflow-x-auto rounded-md bg-studio-canvas p-4"
          >
            <h3 className="m-0 pb-3 text-[15px] font-semibold text-ink">
              Longitudinal eigenvalue modes (4-state pitch matrix)
            </h3>
            <table className="w-full border-collapse text-left text-[14px]">
              <thead>
                <tr className="text-[12px] text-ink-muted">
                  <th scope="col" className="pb-2 pr-4 font-medium">
                    Mode
                  </th>
                  <th scope="col" className="pb-2 pr-4 text-right font-medium">
                    Eigenvalue (1/s)
                  </th>
                  <th scope="col" className="pb-2 pr-4 text-right font-medium">
                    Period
                  </th>
                  <th scope="col" className="pb-2 pr-4 text-right font-medium">
                    Damping ζ
                  </th>
                  <th scope="col" className="pb-2 text-right font-medium">
                    Half / double time
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.modes.map((mode) => (
                  <tr
                    key={`${mode.id}-${mode.realPart.toFixed(4)}`}
                    className="border-t border-studio-fill"
                  >
                    <td className="py-2 pr-4 font-medium text-ink">
                      {mode.label}
                      <span className="ml-2 text-[12px] font-normal text-ink-muted">
                        ({mode.stable ? "damped" : "divergent"})
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-2 pr-4 text-right text-ink-body">
                      {fmt(mode.realPart, 3)}
                      {mode.imagPart > 0 ? ` ± ${fmt(mode.imagPart, 3)}i` : ""}
                    </td>
                    <td className="whitespace-nowrap py-2 pr-4 text-right text-ink-body">
                      {mode.periodS !== null ? `${fmt(mode.periodS, 2)} s` : "—"}
                    </td>
                    <td className="whitespace-nowrap py-2 pr-4 text-right text-ink-body">
                      {mode.dampingRatio !== null
                        ? fmt(mode.dampingRatio, 3)
                        : "—"}
                    </td>
                    <td className="whitespace-nowrap py-2 text-right text-ink-body">
                      {mode.halfOrDoubleS !== null
                        ? `${mode.stable ? "t½" : "t₂"} = ${fmt(mode.halfOrDoubleS, 2)} s`
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
