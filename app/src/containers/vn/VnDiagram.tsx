import { useAtomValue } from "jotai";
import { useMemo } from "react";

import { SheetChart } from "../../components/chart/SheetChart";
import { NumberEntry, ResetButton } from "../../components/sheet/EntryRow";
import type { HintSpec } from "../../components/sheet/Hint";
import { InputSection } from "../../components/sheet/InputSection";
import { Figure, Notes, Panel } from "../../components/sheet/Panel";
import { CarriedList } from "../../components/sheet/SheetEntry";
import { SheetFrame } from "../../components/sheet/SheetFrame";
import { ValueRow } from "../../components/sheet/ValueRow";
import tokens from "../../design-tokens";
import { resolvedPlanformAtom } from "../../domain/layoutInputs";
import { usePersistentState } from "../../hooks/usePersistentState";
import {
  DEFAULT_GUST_INPUTS,
  deriveVn,
  deriveVnGusts,
  envelopeSpeeds,
  vnEnvelope,
  type VnGustInputs,
  VnInputs,
  vnWarnings,
} from "./vnCompute";
import { WORKBOOK_INPUTS } from "./vnFixture";

const { chart } = tokens.colors;

const nf = (value: number, digits = 2) => {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value);
};

interface EntrySpec extends HintSpec {
  field: keyof VnInputs;
  unit?: string;
  source: "entry" | "carried" | "seed";
}

const FIELDS: EntrySpec[] = [
  {
    field: "limitLoadFactor",
    label: "Limit load factor",
    cell: "C3",
    source: "entry",
    body: "The most g the structure is designed to take without permanent deformation. Component weights are sized for 1.5 times this.",
    typical: "FAR 23 requires at least 2.1 + 24000/(W + 10000).",
    cite: "FAR 23.337",
  },
  {
    field: "gearLoadFactor",
    label: "Gear load factor",
    cell: "C6",
    source: "entry",
    body: "Load factor at the gear on landing. The landing case is 1.5 times it.",
    cite: "FAR 23.473",
  },
  {
    field: "negativeClMax",
    label: "Negative CL max",
    cell: "C8",
    source: "entry",
    body: "Maximum lift the wing makes inverted. Sets the lower stall parabola and so the inverted stall speed.",
    typical: "Usually smaller in magnitude than the positive CL max.",
  },
  {
    field: "mtowLb",
    label: "Takeoff weight",
    unit: "lb",
    cell: "I32",
    source: "carried",
    origin: "SHEET 01",
    body: "Design gross weight. It sets the Least allowed on the limit load factor and divides both stall parabolas.",
  },
  {
    field: "wingAreaM2",
    label: "Wing area",
    unit: "m²",
    cell: "H80",
    source: "carried",
    origin: "SHEET 02",
    body: "Reference area. With CL max it fixes how much load factor the wing can pull at a given speed.",
  },
  {
    field: "clMax",
    label: "CL max",
    cell: "B10",
    source: "carried",
    origin: "SHEET 02",
    body: "Maximum lift coefficient clean. Sets the upper stall parabola and with it the corner speed.",
  },
  {
    field: "stallSpeedKcas",
    label: "Stall speed",
    unit: "kt",
    cell: "B11",
    source: "carried",
    origin: "SHEET 02",
    body: "One-g stall.",
  },
  {
    field: "cruiseSpeedKcas",
    label: "Cruise speed",
    unit: "kt",
    cell: "B16",
    source: "seed",
    origin: "TAKE-OFF WB",
    body: "Design cruise speed. The dive speed is 1.4 times it.",
  },
];

interface GustEntrySpec extends HintSpec {
  field: keyof Pick<
    VnGustInputs,
    "cruiseGustFps" | "diveGustFps" | "meanChordM" | "aspectRatio"
  >;
  unit?: string;
}

const GUST_FIELDS: GustEntrySpec[] = [
  {
    field: "cruiseGustFps",
    label: "Cruise gust speed",
    unit: "ft/s",
    body: "Derived sharp-edged vertical gust velocity at design cruise speed VC.",
    typical: "50 ft/s up to 20,000 ft under FAR 23.333(c)(1).",
    cite: "FAR 23.333(c), 23.341",
  },
  {
    field: "diveGustFps",
    label: "Dive gust speed",
    unit: "ft/s",
    body: "Derived sharp-edged vertical gust velocity at design dive speed VD.",
    typical: "25 ft/s up to 20,000 ft under FAR 23.333(c)(1).",
    cite: "FAR 23.333(c), 23.341",
  },
  {
    field: "meanChordM",
    label: "Mean aerodynamic chord",
    unit: "m",
    body: "Wing mean chord used in the Pratt aircraft mass ratio μg. Carried automatically when the Wing & Airfoil planform is resolved.",
    cite: "FAR 23.341(b)",
  },
  {
    field: "aspectRatio",
    label: "Wing aspect ratio",
    body: "Used to estimate the 3D wing lift-curve slope for gust response when no aerodynamic sheet slope is carried.",
    cite: "Raymer 6th ed., §14.3",
  },
];

interface ViewState {
  inputs: VnInputs;
  gustInputs?: VnGustInputs;
  openSections: { entries: boolean; gusts?: boolean; carried: boolean };
}

const DEFAULT_VIEW: ViewState = {
  inputs: WORKBOOK_INPUTS,
  gustInputs: DEFAULT_GUST_INPUTS,
  openSections: { entries: true, gusts: true, carried: false },
};

export default function VnDiagram() {
  const [view, setView] = usePersistentState<ViewState>(
    "kenya-one:vn:view",
    DEFAULT_VIEW
  );
  const { inputs, openSections } = view;
  const planform = useAtomValue(resolvedPlanformAtom);

  const gustInputs = useMemo<VnGustInputs>(() => {
    const saved = view.gustInputs ?? DEFAULT_GUST_INPUTS;
    return planform
      ? {
          ...saved,
          meanChordM: planform.mean,
          aspectRatio: planform.aspect,
        }
      : saved;
  }, [planform, view.gustInputs]);

  const derived = useMemo(() => deriveVn(inputs), [inputs]);
  const gusts = useMemo(
    () => deriveVnGusts(inputs, derived, gustInputs),
    [inputs, derived, gustInputs]
  );
  const points = useMemo(() => vnEnvelope(inputs, derived), [inputs, derived]);
  const warnings = useMemo(
    () => vnWarnings(inputs, derived, gusts),
    [inputs, derived, gusts]
  );

  const setField = (field: keyof VnInputs, next: number) =>
    setView((current) => ({
      ...current,
      inputs: { ...current.inputs, [field]: next },
    }));
  const setGustField = (
    field: GustEntrySpec["field"],
    next: number
  ) =>
    setView((current) => ({
      ...current,
      gustInputs: {
        ...(current.gustInputs ?? DEFAULT_GUST_INPUTS),
        [field]: next,
      },
    }));
  const toggle = (key: keyof ViewState["openSections"], open: boolean) =>
    setView((current) => ({
      ...current,
      openSections: { ...current.openSections, [key]: open },
    }));

  const speeds = envelopeSpeeds(inputs, derived);
  const yMax = Math.max(inputs.limitLoadFactor, gusts.nGustVcPos, gusts.nGustVdPos);
  const yMin = Math.min(
    derived.maxNegativeLoadFactor,
    gusts.nGustVcNeg,
    gusts.nGustVdNeg
  );
  const mark = (at: number, name: string) => ({
    name,
    x: [at, at],
    y: [yMin, yMax],
    marker: true,
  });

  type Row = { label: string; value: string; hint: Omit<HintSpec, "label"> };

  const characteristics: Row[] = [
    { label: "Stall", value: `${nf(inputs.stallSpeedKcas, 1)} kt`, hint: { cell: "B11", origin: "SHEET 02", body: "One-g stall speed clean. The envelope's first corner." } },
    { label: "Inverted stall", value: `${nf(derived.invertedStallSpeedKcas, 1)} kt`, hint: { cell: "F5", body: "Stall speed inverted, where the negative parabola reaches minus one g." } },
    { label: "Negative maneuvering", value: `${nf(derived.negativeCornerSpeedKcas, 1)} kt`, hint: { cell: "F6", body: "Where the negative parabola meets the maximum negative load factor." } },
    { label: "Maneuvering", value: `${nf(derived.cornerSpeedKcas, 1)} kt`, hint: { cell: "F3", body: "Below it the wing stalls before the structure is overloaded, which makes it the fastest speed at which full control deflection is safe.", cite: "FAR 23.335(c)" } },
    { label: "Cruise", value: `${nf(inputs.cruiseSpeedKcas, 1)} kt`, hint: { cell: "B16", body: "Design cruise speed." } },
    { label: "Dive", value: `${nf(derived.diveSpeedKcas, 1)} kt`, hint: { cell: "C9", formula: "1.4 × VC", body: "Design dive speed, the right-hand edge of the envelope." } },
  ];

  const loadFactors: Row[] = [
    { label: "Least allowed", value: nf(derived.minimumLimitLoadFactor, 3), hint: { cell: "C2", formula: "2.1 + 24000/(W + 10000)", body: "The least limit load factor the rule allows at this weight.", cite: "FAR 23.337" } },
    { label: "Maneuver limit", value: nf(inputs.limitLoadFactor, 2), hint: { cell: "C3", body: "The chosen maneuver limit load factor. Must clear the floor above." } },
    { label: "Cruise gust (+ / −)", value: `+${nf(gusts.nGustVcPos, 2)} / ${nf(gusts.nGustVcNeg, 2)}`, hint: { formula: "1 ± Kg · Ude · VC · CLα · ρ₀ / (2 W/S)", body: `Pratt gust load factor at cruise speed (Kg = ${nf(gusts.gustAlleviationKg, 3)}, μg = ${nf(gusts.massRatioMu, 1)}).`, cite: "FAR 23.341" } },
    { label: "Dive gust (+ / −)", value: `+${nf(gusts.nGustVdPos, 2)} / ${nf(gusts.nGustVdNeg, 2)}`, hint: { formula: "1 ± Kg · Ude · VD · CLα · ρ₀ / (2 W/S)", body: "Pratt gust load factor at design dive speed.", cite: "FAR 23.341" } },
    { label: "Governing limit", value: nf(gusts.governingPositiveLimit, 2), hint: { formula: "max(n_maneuver, n_gust)", body: gusts.gustGovernsPositive ? "Gust loads exceed the maneuver limit and govern the wing structure." : "Maneuver limit exceeds both cruise and dive gusts." } },
    { label: "Ultimate", value: nf(gusts.governingUltimateLoadFactor, 2), hint: { cell: "C4", formula: "1.5 × governing limit", body: "Component weights and the wing spar caps are sized for this." } },
    { label: "Landing", value: nf(derived.landingLoadFactor, 2), hint: { cell: "C5", formula: "1.5 × gear", body: "Sizes the main and nose gear weights." } },
    { label: "Most negative", value: nf(gusts.governingNegativeLimit, 2), hint: { cell: "C7", formula: "min(−0.4 × limit, n_gust_neg)", body: "The floor of the combined maneuver and gust envelope." } },
  ];

  const below = inputs.limitLoadFactor < derived.minimumLimitLoadFactor;
  return (
    <SheetFrame
      title={
        below
          ? `The limit load factor is below the ${nf(derived.minimumLimitLoadFactor)} required`
          : gusts.gustGovernsPositive
            ? `Gust loads govern — structure must carry ${nf(gusts.governingUltimateLoadFactor)} g`
            : `The structure must carry ${nf(derived.ultimateLoadFactor)} g`
      }
      note={
        gusts.gustGovernsPositive
          ? `Cruise or dive gusts reach ${nf(gusts.governingPositiveLimit)} g (above the ${nf(inputs.limitLoadFactor)} g maneuver limit), giving an ultimate load factor of ${nf(gusts.governingUltimateLoadFactor)} g.`
          : `That is 1.5 times the limit load factor of ${nf(inputs.limitLoadFactor)}. Cruise gusts reach +${nf(gusts.nGustVcPos)} / ${nf(gusts.nGustVcNeg)} g, inside the maneuver envelope.`
      }
      results={[
        {
          label: "Ultimate load factor",
          value: nf(gusts.governingUltimateLoadFactor),
          over: below || gusts.gustGovernsPositive,
        },
        {
          label: "Cruise gust (+g)",
          value: nf(gusts.nGustVcPos),
          over: gusts.gustGovernsPositive,
        },
        {
          label: "Maneuvering speed",
          value: `${nf(derived.cornerSpeedKcas, 1)} kt`,
        },
      ]}
      entries={
        <>
          <InputSection
            title="Load factors and speed"
            open={openSections.entries}
            onToggle={(open) => toggle("entries", open)}
          >
            {FIELDS.filter(({ source }) => source !== "carried").map((spec) => (
              <NumberEntry
                key={spec.field}
                id={`vn-${spec.field}`}
                spec={spec}
                value={inputs[spec.field]}
                onChange={(next) => setField(spec.field, next)}
              />
            ))}
          </InputSection>
          <InputSection
            title="Gust envelope"
            open={openSections.gusts ?? true}
            onToggle={(open) => toggle("gusts", open)}
          >
            {GUST_FIELDS.map((spec) => (
              <NumberEntry
                key={spec.field}
                id={`vn-gust-${spec.field}`}
                spec={spec}
                value={gustInputs[spec.field]}
                onChange={(next) => setGustField(spec.field, next)}
              />
            ))}
          </InputSection>
          <InputSection
            title="From other sheets"
            open={openSections.carried}
            onToggle={(open) => toggle("carried", open)}
          >
            <CarriedList
              prefix="vn"
              specs={FIELDS.filter(({ source }) => source === "carried").map(
                (spec) => ({
                  ...spec,
                  value: nf(inputs[spec.field]),
                  resolved: true,
                })
              )}
            />
          </InputSection>
          <ResetButton onClick={() => setView({ ...DEFAULT_VIEW })}>
            Reset envelope entries
          </ResetButton>
        </>
      }
    >
      <Figure
        id="vn-envelope"
        title="Maneuver and gust load factors against airspeed"
        body="Solid lines show the maneuver envelope (stall parabolas capped at the structural limits). Dashed lines show FAR 23.333 Pratt vertical gust lines at cruise and dive speeds."
        cite="FAR 23.333, 23.341"
      >
        <SheetChart
          label="Positive and negative maneuver and gust load factor limits against airspeed."
          x="Calibrated airspeed, kt"
          y="Load factor, g"
          height={420}
          area={[
            ...speeds.map((speed, i) => ({
              x: speed,
              y: points[i].upperLoadFactor,
            })),
            ...speeds
              .map((speed, i) => ({ x: speed, y: points[i].lowerLoadFactor }))
              .reverse(),
          ]}
          areaColor={chart["blue-wash"]}
          lines={[
            {
              name: "Positive maneuver",
              x: speeds,
              y: points.map((p) => p.upperLoadFactor),
              color: chart.blue,
              main: true,
            },
            {
              name: "Negative maneuver",
              x: speeds,
              y: points.map((p) => p.lowerLoadFactor),
              color: chart.blue,
            },
            {
              name: `Gust +${gustInputs.cruiseGustFps} ft/s (VC)`,
              x: [0, inputs.cruiseSpeedKcas, derived.diveSpeedKcas],
              y: [1, gusts.nGustVcPos, gusts.nGustVdPos],
              dash: "dash",
              color: chart.amber,
              limit: gusts.gustGovernsPositive,
            },
            {
              name: `Gust −${gustInputs.cruiseGustFps} ft/s (VC)`,
              x: [0, inputs.cruiseSpeedKcas, derived.diveSpeedKcas],
              y: [1, gusts.nGustVcNeg, gusts.nGustVdNeg],
              dash: "dash",
              color: chart.amber,
              limit: gusts.gustGovernsNegative,
            },
            {
              name: `Gust ±${gustInputs.diveGustFps} ft/s (VD)`,
              x: [0, derived.diveSpeedKcas],
              y: [1, gusts.nGustVdPos],
              color: chart.green,
              dash: "dot",
            },
            {
              name: "Negative dive gust",
              x: [0, derived.diveSpeedKcas],
              y: [1, gusts.nGustVdNeg],
              color: chart.green,
              dash: "dot",
            },
            mark(derived.cornerSpeedKcas, "Maneuvering"),
            mark(inputs.cruiseSpeedKcas, "Cruise"),
            mark(derived.diveSpeedKcas, "Dive"),
          ]}
        />
      </Figure>
      <div className="grid gap-6 xl:grid-cols-2">
        {[
          { title: "Speeds", rows: characteristics },
          { title: "Load factors", rows: loadFactors },
        ].map(({ title, rows }) => (
          <Panel key={title} title={title} className="self-start">
            <dl className="m-0">
              {rows.map((row) => (
                <ValueRow
                  key={row.label}
                  id={`vn-${row.label.replace(/\W+/g, "-")}`}
                  {...row}
                />
              ))}
            </dl>
          </Panel>
        ))}
      </div>
      <Notes idPrefix="vn" warnings={warnings} />
    </SheetFrame>
  );
}
