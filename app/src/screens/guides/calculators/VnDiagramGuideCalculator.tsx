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
  computeVnGuideEnvelope,
  VN_PRESETS,
  type VnGuideInputs,
} from "../guideCompute";

type VnPresetKey = keyof typeof VN_PRESETS;
type VnFormState = Record<keyof VnGuideInputs, string>;

function toFormState(inputs: VnGuideInputs): VnFormState {
  return {
    massKg: String(inputs.massKg),
    wingAreaM2: String(inputs.wingAreaM2),
    aspectRatio: String(inputs.aspectRatio),
    clMax: String(inputs.clMax),
    clMaxNeg: String(inputs.clMaxNeg),
    cruiseSpeedMps: String(inputs.cruiseSpeedMps),
    diveRatio: String(inputs.diveRatio),
    nLimitPos: String(inputs.nLimitPos),
    nLimitNeg: String(inputs.nLimitNeg),
    gustVcMps: String(inputs.gustVcMps),
    gustVdMps: String(inputs.gustVdMps),
  };
}

function parseForm(form: VnFormState): VnGuideInputs | null {
  const entries = Object.entries(form) as [keyof VnGuideInputs, string][];
  const parsed = {} as VnGuideInputs;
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

const MPS_TO_KT = 1.94384449;

export default function VnDiagramGuideCalculator() {
  const [preset, setPreset] = useState<VnPresetKey>("ga");
  const [form, setForm] = useState<VnFormState>(() =>
    toFormState(VN_PRESETS.ga.inputs)
  );

  const selectPreset = (next: VnPresetKey) => {
    setPreset(next);
    setForm(toFormState(VN_PRESETS[next].inputs));
  };

  const updateField = (key: keyof VnGuideInputs, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const result = useMemo(() => {
    const parsed = parseForm(form);
    return parsed ? computeVnGuideEnvelope(parsed) : null;
  }, [form]);

  const chartData = useMemo(() => {
    if (!result) return null;

    const upperManoeuvre: Point[] = [
      ...result.manoeuvreCurve.map((p): Point => [p.speedMps, p.upperN]),
      [result.vdMps, 0],
    ];
    const lowerManoeuvre: Point[] = [
      ...result.manoeuvreCurve.map((p): Point => [p.speedMps, p.lowerN]),
      [result.vdMps, 0],
    ];
    const gustPositive: Point[] = [
      [0, 1],
      [result.vcMps, result.nGustVcPos],
      [result.vdMps, result.nGustVdPos],
    ];
    const gustNegative: Point[] = [
      [0, 1],
      [result.vcMps, result.nGustVcNeg],
      [result.vdMps, result.nGustVdNeg],
    ];

    const maxN = Math.max(
      result.nLimitPos,
      result.nGustVcPos,
      result.nGustVdPos,
      4
    );
    const minN = Math.min(
      result.nLimitNeg,
      result.nGustVcNeg,
      result.nGustVdNeg,
      -2
    );

    const series: Series[] = [
      {
        label: "Manoeuvre (+)",
        points: upperManoeuvre,
        main: true,
        color: tokens.colors.ink.DEFAULT,
      },
      {
        label: "Manoeuvre (−)",
        points: lowerManoeuvre,
        main: true,
        color: tokens.colors.ink.DEFAULT,
      },
      {
        label: "Gust (+)",
        points: gustPositive,
        dash: "7 5",
        color: tokens.colors.accent.DEFAULT,
      },
      {
        label: "Gust (−)",
        points: gustNegative,
        dash: "7 5",
        color: tokens.colors.accent.DEFAULT,
      },
    ];

    return {
      xDomain: niceDomain(0, result.vdMps * 1.05, 6),
      yDomain: niceDomain(minN - 0.5, maxN + 0.5, 6),
      series,
    };
  }, [result]);

  return (
    <section
      aria-labelledby="vn-calculator-heading"
      className="flex flex-col gap-5 rounded-lg bg-studio-panel p-6 sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2
            id="vn-calculator-heading"
            className="m-0 text-[20px] font-semibold leading-[1.25] tracking-[-0.01em] text-ink"
          >
            Interactive V-n flight envelope calculator
          </h2>
          <p className="m-0 pt-1.5 text-[14px] text-ink-body">
            Adjust aircraft or UAV mass, wing geometry, limits, and derived gust
            velocities to inspect whether manoeuvre or Pratt gust loads govern.
          </p>
        </div>
        <div
          role="group"
          aria-label="V-n diagram preset"
          className={`flex gap-[3px] rounded-md p-[3px] ${CHOICE_TRACK}`}
        >
          {(Object.keys(VN_PRESETS) as VnPresetKey[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={preset === key}
              onClick={() => selectPreset(key)}
              className={`min-h-[34px] rounded-[5px] px-3 text-[13px] font-medium transition-colors ${PAGE_FOCUS} ${CHOICE_OPTION}`}
            >
              {VN_PRESETS[key].label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {(
          [
            ["massKg", "Takeoff mass", "kg"],
            ["wingAreaM2", "Wing reference area S", "m²"],
            ["aspectRatio", "Wing aspect ratio AR", "—"],
            ["clMax", "Positive CL,max", "—"],
            ["clMaxNeg", "Negative CL,max", "—"],
            ["cruiseSpeedMps", "Design cruise speed VC", "m/s"],
            ["diveRatio", "Dive speed ratio VD / VC", "—"],
            ["nLimitPos", "Positive limit load n+", "g"],
            ["nLimitNeg", "Negative limit load n−", "g"],
            ["gustVcMps", "Cruise gust Ude at VC", "m/s"],
            ["gustVdMps", "Dive gust Ude at VD", "m/s"],
          ] as const
        ).map(([key, label, unit]) => (
          <div key={key} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor={`vn-${key}`}
                className="text-[13px] font-medium text-ink"
              >
                {label}
              </label>
              <span className="text-[12px] text-ink-muted">{unit}</span>
            </div>
            <input
              id={`vn-${key}`}
              type="text"
              inputMode="decimal"
              value={form[key]}
              onChange={(event) => updateField(key, event.target.value)}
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
          Enter positive mass, wing area, aspect ratio, positive CL,max, cruise
          speed, dive ratio ≥ 1.1, positive limit ≥ 1 g, and negative CL,max /
          negative limit below 0 to solve the V-n envelope.
        </p>
      ) : (
        <div className="flex flex-col gap-5 pt-1">
          <div
            aria-label="V-n envelope summary"
            className="rounded-md bg-studio-canvas p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3">
              <p className="m-0 text-[16px] font-semibold text-ink">
                {result.gustGoverns
                  ? `Gust loads govern at ${fmt(result.governingLimitG, 2)} g (ultimate ${fmt(result.ultimateLoadFactor, 2)} g)`
                  : `Manoeuvre limit governs at ${fmt(result.governingLimitG, 2)} g (ultimate ${fmt(result.ultimateLoadFactor, 2)} g)`}
              </p>
              <span className="text-[13px] text-ink-muted">
                W/S = {fmt(result.wingLoadingKgM2, 1)} kg/m² · Kg ={" "}
                {fmt(result.gustAlleviationKg, 3)}
              </span>
            </div>

            <dl className="m-0 grid gap-3 border-t border-studio-fill pt-3 text-[14px] sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-[12px] text-ink-muted">Stall speed VS</dt>
                <dd className="m-0 pt-0.5 font-semibold text-ink">
                  {fmt(result.vsMps, 1)} m/s ({fmt(result.vsMps * MPS_TO_KT, 0)} kt)
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-ink-muted">Corner speed VA</dt>
                <dd className="m-0 pt-0.5 font-semibold text-ink">
                  {fmt(result.vaMps, 1)} m/s ({fmt(result.vaMps * MPS_TO_KT, 0)} kt)
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-ink-muted">Dive speed VD</dt>
                <dd className="m-0 pt-0.5 font-semibold text-ink">
                  {fmt(result.vdMps, 1)} m/s ({fmt(result.vdMps * MPS_TO_KT, 0)} kt)
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-ink-muted">
                  Cruise gust n (VC)
                </dt>
                <dd className="m-0 pt-0.5 font-semibold text-ink">
                  +{fmt(result.nGustVcPos, 2)} / {fmt(result.nGustVcNeg, 2)} g
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-ink-muted">Dive gust n (VD)</dt>
                <dd className="m-0 pt-0.5 font-semibold text-ink">
                  +{fmt(result.nGustVdPos, 2)} / {fmt(result.nGustVdNeg, 2)} g
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-ink-muted">
                  Mass ratio μg
                </dt>
                <dd className="m-0 pt-0.5 font-semibold text-ink">
                  {fmt(result.massRatioMu, 1)}
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-ink-muted">
                  3D lift slope CLα
                </dt>
                <dd className="m-0 pt-0.5 font-semibold text-ink">
                  {fmt(result.liftSlopePerRad, 2)} /rad
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-ink-muted">
                  FAR 23 normal floor
                </dt>
                <dd className="m-0 pt-0.5 font-semibold text-ink">
                  {fmt(result.far23FloorG, 2)} g
                </dd>
              </div>
            </dl>
          </div>

          {result.warnings.length > 0 ? (
            <ul
              aria-label="Envelope checks"
              className="m-0 list-disc rounded-md bg-attention-wash py-2.5 pl-8 pr-4 text-[14px] text-ink-body"
            >
              {result.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          ) : null}

          <div className="rounded-md bg-studio-canvas p-3">
            <LineChart
              label={`V-n flight envelope up to dive speed ${fmt(result.vdMps, 1)} m/s with governing limit ${fmt(result.governingLimitG, 2)} g`}
              x={chartData.xDomain}
              y={chartData.yDomain}
              xLabel="Equivalent airspeed (m/s)"
              yLabel="Load factor n (g)"
              series={chartData.series}
              limit={{
                x: result.vdMps,
                label: `VD ${fmt(result.vdMps, 1)} m/s`,
              }}
              point={{
                at: [result.vaMps, result.nLimitPos],
                label: `VA ${fmt(result.vaMps, 1)} m/s`,
              }}
              ground={tokens.colors.studio.canvas}
            />
          </div>
        </div>
      )}
    </section>
  );
}
