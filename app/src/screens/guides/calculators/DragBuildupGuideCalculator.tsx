import { useMemo, useState } from "react";

import { CHOICE_OPTION, CHOICE_TRACK } from "../../../components/choiceOption";
import { PAGE_FOCUS } from "../../../components/pageButton";
import {
  computeDragBuildupGuide,
  DRAG_PRESETS,
  type DragGuideInputs,
} from "../guideCompute";

type DragPresetKey = keyof typeof DRAG_PRESETS;
type DragFormState = Record<keyof DragGuideInputs, string>;

function toFormState(inputs: DragGuideInputs): DragFormState {
  return {
    cruiseSpeedMps: String(inputs.cruiseSpeedMps),
    altitudeM: String(inputs.altitudeM),
    wingAreaM2: String(inputs.wingAreaM2),
    wingMacM: String(inputs.wingMacM),
    wingTc: String(inputs.wingTc),
    wingSweepDeg: String(inputs.wingSweepDeg),
    wingLaminarPct: String(inputs.wingLaminarPct),
    fuselageLengthM: String(inputs.fuselageLengthM),
    fuselageDiameterM: String(inputs.fuselageDiameterM),
    fuselageWettedM2: String(inputs.fuselageWettedM2),
    fuselageLaminarPct: String(inputs.fuselageLaminarPct),
    tailWettedM2: String(inputs.tailWettedM2),
    tailMacM: String(inputs.tailMacM),
    tailTc: String(inputs.tailTc),
    tailInterferenceQ: String(inputs.tailInterferenceQ),
    gearFrontalM2: String(inputs.gearFrontalM2),
    gimbalFrontalM2: String(inputs.gimbalFrontalM2),
    stoppedRotorCount: String(inputs.stoppedRotorCount),
    stoppedRotorDiameterMm: String(inputs.stoppedRotorDiameterMm),
    excrescencePct: String(inputs.excrescencePct),
  };
}

function parseForm(form: DragFormState): DragGuideInputs | null {
  const entries = Object.entries(form) as [keyof DragGuideInputs, string][];
  const parsed = {} as DragGuideInputs;
  for (const [key, raw] of entries) {
    if (raw.trim() === "") return null;
    const value = Number(raw);
    if (!Number.isFinite(value)) return null;
    parsed[key] = value;
  }
  return parsed;
}

const fmt = (value: number, digits = 4) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

const fmtRe = (re: number) =>
  re >= 1e6 ? `${(re / 1e6).toFixed(2)}×10⁶` : `${Math.round(re / 1e3)}×10³`;

export default function DragBuildupGuideCalculator() {
  const [preset, setPreset] = useState<DragPresetKey>("ga");
  const [form, setForm] = useState<DragFormState>(() =>
    toFormState(DRAG_PRESETS.ga.inputs)
  );

  const selectPreset = (next: DragPresetKey) => {
    setPreset(next);
    setForm(toFormState(DRAG_PRESETS[next].inputs));
  };

  const updateField = (key: keyof DragGuideInputs, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const result = useMemo(() => {
    const parsed = parseForm(form);
    return parsed ? computeDragBuildupGuide(parsed) : null;
  }, [form]);

  return (
    <section
      aria-labelledby="drag-calculator-heading"
      className="flex flex-col gap-5 rounded-lg bg-studio-panel p-6 sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2
            id="drag-calculator-heading"
            className="m-0 text-[20px] font-semibold leading-[1.25] tracking-[-0.01em] text-ink"
          >
            Interactive component drag build-up calculator
          </h2>
          <p className="m-0 pt-1.5 text-[14px] text-ink-body">
            Compute zero-lift drag coefficient (CD,0) from component Reynolds
            numbers, mixed laminar-turbulent flat-plate skin friction, Raymer
            form factors, and UAV or landing-gear protuberances.
          </p>
        </div>
        <div
          role="group"
          aria-label="Drag build-up preset"
          className={`flex gap-[3px] rounded-md p-[3px] ${CHOICE_TRACK}`}
        >
          {(Object.keys(DRAG_PRESETS) as DragPresetKey[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={preset === key}
              onClick={() => selectPreset(key)}
              className={`min-h-[34px] rounded-[5px] px-3 text-[13px] font-medium transition-colors ${PAGE_FOCUS} ${CHOICE_OPTION}`}
            >
              {DRAG_PRESETS[key].label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {(
          [
            ["cruiseSpeedMps", "Cruise airspeed", "m/s"],
            ["altitudeM", "Cruise altitude (ISA)", "m"],
            ["wingAreaM2", "Wing reference area S", "m²"],
            ["wingMacM", "Wing mean chord", "m"],
            ["wingTc", "Wing thickness t/c", "ratio"],
            ["wingLaminarPct", "Wing laminar flow", "%"],
            ["fuselageLengthM", "Fuselage length", "m"],
            ["fuselageDiameterM", "Fuselage equiv. diam.", "m"],
            ["fuselageWettedM2", "Fuselage wetted area", "m²"],
            ["tailWettedM2", "Tail wetted area", "m²"],
            ["tailInterferenceQ", "Tail interference Q", "—"],
            ["gearFrontalM2", "Fixed gear frontal area", "m²"],
            ["gimbalFrontalM2", "External gimbal area", "m²"],
            ["stoppedRotorCount", "Stopped VTOL rotors", "count"],
            ["stoppedRotorDiameterMm", "Lift rotor diameter", "mm"],
            ["excrescencePct", "Leakage & misc.", "%"],
          ] as const
        ).map(([key, label, unit]) => (
          <div key={key} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor={`drag-${key}`}
                className="text-[13px] font-medium text-ink"
              >
                {label}
              </label>
              <span className="text-[12px] text-ink-muted">{unit}</span>
            </div>
            <input
              id={`drag-${key}`}
              type="text"
              inputMode="decimal"
              value={form[key]}
              onChange={(event) => updateField(key, event.target.value)}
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
          Enter valid positive geometry, speed, thickness ratio (0 to 0.4),
          altitude (0 to 20,000 m), and non-negative miscellaneous drag areas to
          compute the component build-up.
        </p>
      ) : (
        <div className="flex flex-col gap-5 pt-1">
          <div
            aria-label="Drag build-up summary"
            className="rounded-md bg-studio-canvas p-4 sm:p-5"
          >
            <dl className="m-0 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-[12px] text-ink-muted">Total CD,0</dt>
                <dd className="m-0 pt-0.5 text-[22px] font-semibold text-ink">
                  {fmt(result.totalCd0, 4)}
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-ink-muted">
                  Equivalent skin friction Cfe
                </dt>
                <dd className="m-0 pt-0.5 text-[18px] font-semibold text-ink">
                  {fmt(result.equivalentCfe, 5)}
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-ink-muted">
                  Wing Reynolds / Mach
                </dt>
                <dd className="m-0 pt-0.5 text-[16px] font-semibold text-ink">
                  {fmtRe(result.wingReynolds)} · M {result.mach.toFixed(2)}
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-ink-muted">
                  Total wetted area Swet
                </dt>
                <dd className="m-0 pt-0.5 text-[16px] font-semibold text-ink">
                  {result.totalWettedM2.toFixed(2)} m² (Swet/S ={" "}
                  {(result.totalWettedM2 / Number(form.wingAreaM2)).toFixed(2)})
                </dd>
              </div>
            </dl>
          </div>

          <div
            aria-label="Component drag breakdown"
            className="overflow-x-auto rounded-md bg-studio-canvas p-4"
          >
            <table className="w-full border-collapse text-left text-[14px]">
              <thead>
                <tr className="text-[12px] text-ink-muted">
                  <th scope="col" className="pb-2 pr-4 font-medium">
                    Component
                  </th>
                  <th scope="col" className="pb-2 pr-4 text-right font-medium">
                    Re
                  </th>
                  <th scope="col" className="pb-2 pr-4 text-right font-medium">
                    Cf
                  </th>
                  <th scope="col" className="pb-2 pr-4 text-right font-medium">
                    FF
                  </th>
                  <th scope="col" className="pb-2 pr-4 text-right font-medium">
                    CD,0
                  </th>
                  <th scope="col" className="pb-2 text-right font-medium">
                    Share
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((item) => (
                  <tr
                    key={item.id}
                    className="border-t border-studio-fill align-middle"
                  >
                    <td className="py-2 pr-4">
                      <div className="font-medium text-ink">{item.label}</div>
                      <div className="text-[12px] text-ink-muted">
                        {item.note}
                      </div>
                    </td>
                    <td className="whitespace-nowrap py-2 pr-4 text-right text-ink-body">
                      {item.reynolds !== null ? fmtRe(item.reynolds) : "—"}
                    </td>
                    <td className="whitespace-nowrap py-2 pr-4 text-right text-ink-body">
                      {item.cf !== null ? item.cf.toFixed(5) : "—"}
                    </td>
                    <td className="whitespace-nowrap py-2 pr-4 text-right text-ink-body">
                      {item.formFactor !== null
                        ? item.formFactor.toFixed(2)
                        : "—"}
                    </td>
                    <td className="whitespace-nowrap py-2 pr-4 text-right font-medium text-ink">
                      {fmt(item.cd0, 5)}
                    </td>
                    <td className="whitespace-nowrap py-2 text-right text-ink-body">
                      {item.sharePct.toFixed(1)}%
                      <span
                        aria-hidden="true"
                        className="ml-2 inline-block h-2 w-16 overflow-hidden rounded-full bg-studio-fill align-middle"
                      >
                        <span
                          className="block h-full bg-ink"
                          style={{
                            width: `${Math.min(100, Math.max(2, item.sharePct))}%`,
                          }}
                        />
                      </span>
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
