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
  computeTailSizingGuide,
  TAIL_PRESETS,
  type TailGuideInputs,
} from "../guideCompute";

type TailPresetKey = keyof typeof TAIL_PRESETS;
type TailNumericField = Exclude<keyof TailGuideInputs, "twinBoom">;
type TailFormState = Record<TailNumericField, string>;

function toFormState(inputs: TailGuideInputs): TailFormState {
  return {
    wingArea: String(inputs.wingArea),
    meanChord: String(inputs.meanChord),
    span: String(inputs.span),
    htVolume: String(inputs.htVolume),
    vtVolume: String(inputs.vtVolume),
    rootRadius: String(inputs.rootRadius),
    tipRadius: String(inputs.tipRadius),
    htAspectRatio: String(inputs.htAspectRatio),
    vtAspectRatio: String(inputs.vtAspectRatio),
    fuselageLengthM: String(inputs.fuselageLengthM),
  };
}

function parseForm(
  form: TailFormState,
  twinBoom: boolean
): TailGuideInputs | null {
  const entries = Object.entries(form) as [TailNumericField, string][];
  const parsed = { twinBoom } as TailGuideInputs;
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

export default function TailSizingGuideCalculator() {
  const [preset, setPreset] = useState<TailPresetKey>("ga");
  const [twinBoom, setTwinBoom] = useState<boolean>(
    TAIL_PRESETS.ga.inputs.twinBoom
  );
  const [form, setForm] = useState<TailFormState>(() =>
    toFormState(TAIL_PRESETS.ga.inputs)
  );

  const selectPreset = (next: TailPresetKey) => {
    setPreset(next);
    setTwinBoom(TAIL_PRESETS[next].inputs.twinBoom);
    setForm(toFormState(TAIL_PRESETS[next].inputs));
  };

  const result = useMemo(() => {
    const parsed = parseForm(form, twinBoom);
    return parsed ? computeTailSizingGuide(parsed) : null;
  }, [form, twinBoom]);

  const chartData = useMemo(() => {
    if (!result) return null;
    const totalPoints: Point[] = result.curve.map((p) => [p.arm, p.wettedArea]);
    const conePoints: Point[] = result.curve.map((p) => [p.arm, p.coneArea]);
    const maxY = Math.max(...totalPoints.map(([, y]) => y));
    const series: Series[] = [
      {
        label: "Total aft wetted area",
        points: totalPoints,
        main: true,
        color: tokens.colors.ink.DEFAULT,
      },
      {
        label: twinBoom ? "Twin booms wetted area" : "Tailcone wetted area",
        points: conePoints,
        dash: "7 5",
        color: tokens.colors.accent.DEFAULT,
      },
    ];
    return {
      xDomain: niceDomain(
        result.curve[0].arm,
        result.curve[result.curve.length - 1].arm,
        6
      ),
      yDomain: niceDomain(0, maxY * 1.05, 6),
      series,
    };
  }, [result, twinBoom]);

  return (
    <section
      aria-labelledby="tail-calculator-heading"
      className="flex flex-col gap-5 rounded-lg bg-studio-panel p-6 sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2
            id="tail-calculator-heading"
            className="m-0 text-[20px] font-semibold leading-[1.25] tracking-[-0.01em] text-ink"
          >
            Interactive tail volume and optimum tail-arm calculator
          </h2>
          <p className="m-0 pt-1.5 text-[14px] text-ink-body">
            Solve the minimum-wetted-area tail arm (Gudmundsson Eq. 11-56),
            horizontal and vertical tail geometry, equivalent V-tail dihedral,
            and Raymer/Sadraey arm comparisons.
          </p>
        </div>
        <div
          role="group"
          aria-label="Tail sizing preset"
          className={`flex gap-[3px] rounded-md p-[3px] ${CHOICE_TRACK}`}
        >
          {(Object.keys(TAIL_PRESETS) as TailPresetKey[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={preset === key}
              onClick={() => selectPreset(key)}
              className={`min-h-[34px] rounded-[5px] px-3 text-[13px] font-medium transition-colors ${PAGE_FOCUS} ${CHOICE_OPTION}`}
            >
              {TAIL_PRESETS[key].label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <span className="text-[13px] font-medium text-ink">
          Aft structure arrangement
        </span>
        <div
          role="group"
          aria-label="Aft structure arrangement"
          className={`flex gap-[3px] rounded-md p-[3px] ${CHOICE_TRACK}`}
        >
          {(
            [
              [false, "Single tailcone"],
              [true, "Twin booms"],
            ] as const
          ).map(([isTwin, label]) => (
            <button
              key={label}
              type="button"
              aria-pressed={twinBoom === isTwin}
              onClick={() => setTwinBoom(isTwin)}
              className={`min-h-[32px] rounded-[5px] px-3 text-[13px] font-medium transition-colors ${PAGE_FOCUS} ${CHOICE_OPTION}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
        {(
          [
            ["wingArea", "Wing area S", "m²"],
            ["span", "Wing span b", "m"],
            ["meanChord", "Wing MAC c", "m"],
            ["htVolume", "Horizontal VHT", "—"],
            ["vtVolume", "Vertical VVT", "—"],
            [
              "rootRadius",
              twinBoom ? "Boom radius (root)" : "Cone root radius R1",
              "m",
            ],
            [
              "tipRadius",
              twinBoom ? "Boom radius (tip)" : "Cone tip radius R2",
              "m",
            ],
            ["htAspectRatio", "H-tail AR", "—"],
            ["vtAspectRatio", "V-tail AR", "—"],
            ["fuselageLengthM", "Fuselage length", "m"],
          ] as const
        ).map(([key, label, unit]) => (
          <div key={key} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor={`tail-${key}`}
                className="text-[13px] font-medium text-ink"
              >
                {label}
              </label>
              <span className="text-[12px] text-ink-muted">{unit}</span>
            </div>
            <input
              id={`tail-${key}`}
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
          Enter positive wing geometry, volume coefficients, aspect ratios,
          fuselage length, and root radius (with tip radius ≥ 0) to solve tail
          sizing.
        </p>
      ) : (
        <div className="flex flex-col gap-5 pt-1">
          <div
            aria-label="Tail sizing summary"
            className="rounded-md bg-studio-canvas p-4 sm:p-5"
          >
            <dl className="m-0 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-[12px] text-ink-muted">
                  Optimum tail arm (Gudmundsson)
                </dt>
                <dd className="m-0 pt-0.5 text-[20px] font-semibold text-ink">
                  {fmt(result.optimumArmM, 2)} m ({fmt(result.armToMacRatio, 1)}{" "}
                  MAC)
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-ink-muted">
                  Horizontal tail (S / span × chord)
                </dt>
                <dd className="m-0 pt-0.5 text-[15px] font-semibold text-ink">
                  {fmt(result.horizontal.area, 3)} m² ({fmt(result.horizontal.span, 2)}{" "}
                  × {fmt(result.horizontal.chord, 2)} m)
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-ink-muted">
                  Vertical tail (S / span × chord)
                </dt>
                <dd className="m-0 pt-0.5 text-[15px] font-semibold text-ink">
                  {fmt(result.vertical.area, 3)} m² ({fmt(result.vertical.span, 2)}{" "}
                  × {fmt(result.vertical.chord, 2)} m)
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-ink-muted">
                  Equivalent V-tail (Raymer §6.5)
                </dt>
                <dd className="m-0 pt-0.5 text-[15px] font-semibold text-ink">
                  {fmt(result.veeAreaM2, 3)} m² at{" "}
                  {fmt(result.veeDihedralDeg, 1)}° dihedral
                </dd>
              </div>
            </dl>

            <dl className="m-0 mt-4 grid gap-3 border-t border-studio-fill pt-3 text-[13px] sm:grid-cols-3">
              <div>
                <dt className="text-ink-muted">Minimum aft wetted area</dt>
                <dd className="m-0 font-medium text-ink">
                  {fmt(result.wettedAreaM2, 2)} m² (cone/booms{" "}
                  {fmt(result.coneAreaM2, 2)} m²)
                </dd>
              </div>
              <div>
                <dt className="text-ink-muted">
                  Raymer 60% fuselage arm estimate
                </dt>
                <dd className="m-0 font-medium text-ink">
                  {fmt(result.raymerArmM, 2)} m
                </dd>
              </div>
              <div>
                <dt className="text-ink-muted">
                  Sadraey Eq. 6.47 arm (Kc = 1.1)
                </dt>
                <dd className="m-0 font-medium text-ink">
                  {fmt(result.sadraeyArmM, 2)} m
                </dd>
              </div>
            </dl>
          </div>

          {result.shortCoupled ? (
            <p className="m-0 rounded-md bg-attention-wash px-3.5 py-2.5 text-[14px] text-ink-body">
              Short-coupled check (Sadraey p. 300): optimum arm (
              {fmt(result.armToMacRatio, 2)} MAC) is below 3.0 mean chords.
              Expect lower pitch damping and higher sensitivity to CG travel.
            </p>
          ) : null}

          <div className="rounded-md bg-studio-canvas p-3">
            <LineChart
              label={`Aft wetted area versus tail arm showing minimum wetted area ${fmt(result.wettedAreaM2, 2)} m² at ${fmt(result.optimumArmM, 2)} m`}
              x={chartData.xDomain}
              y={chartData.yDomain}
              xLabel="Tail moment arm l (m)"
              yLabel="Aft wetted area (m²)"
              series={chartData.series}
              point={{
                at: [result.optimumArmM, result.wettedAreaM2],
                label: `Optimum l = ${fmt(result.optimumArmM, 2)} m`,
              }}
              ground={tokens.colors.studio.canvas}
            />
          </div>
        </div>
      )}
    </section>
  );
}
