import { useContext, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from "@tanstack/react-table";
import { useAtomValue, useStore, type WritableAtom } from "jotai";

import {
  AviationOptimizerError,
  type AviationCandidate,
  type AviationObjectiveMetrics,
  type AviationOptimizerRequest,
  type AviationOptimizerResult,
  type AviationSearchBounds,
} from "../../api/aviationOptimizer";
import { getCalculationClient } from "../../api/client";
import {
  ChangeTable,
  signed,
  type ChangeRow,
} from "../../components/optimizer/ChangeTable";
import {
  ParetoChart,
  type ParetoMetric,
  type ParetoPoint,
} from "../../components/optimizer/ParetoChart";
import {
  SearchEdge,
  type SearchedRange,
} from "../../components/optimizer/SearchEdge";
import { Blocked } from "../../components/sheet/Blocked";
import { Choice } from "../../components/sheet/Choice";
import { Hint } from "../../components/sheet/Hint";
import { Panel, TABLE } from "../../components/sheet/Panel";
import { QUIET_BUTTON } from "../../components/sheet/quietButton";
import { SheetFrame, SheetShell } from "../../components/sheet/SheetFrame";
import { upstreamWaiting } from "../../components/sheet/waiting";
import { isJetCategory, isUnpoweredCategory } from "../../data/aircraftTypes";
import {
  aircraftTypeAtom,
  aspectRatioAtom,
  cargoPayloadLbAtom,
  cd0Atom,
  climbFractionAtom,
  clMaxAtom,
  committedStagesAtom,
  crewedPropulsionAtom,
  cruiseAltitudeFtAtom,
  cruiseFractionAtom,
  cruiseSpeedKnotsAtom,
  designRangeKmAtom,
  emptyWeightFractionAtom,
  engineCountAtom,
  fuelFractionAtom,
  mtowLbAtom,
  oswaldEfficiencyAtom,
  passengerCountAtom,
  pilotCountAtom,
  powerLoadingAtom,
  propEfficiencyClimbAtom,
  propEfficiencyCruiseAtom,
  propEfficiencyTakeoffAtom,
  quantityStatusesAtom,
  rollingFrictionAtom,
  sectionMomentCoefficientAtom,
  stallSpeedKcasAtom,
  sweepQuarterChordDegAtom,
  takeoffGearDragAtom,
  taperRatioAtom,
  taxiFractionAtom,
  thicknessToChordAtom,
  vmaxKnotsAtom,
  wingLoadingAtom,
  wingLoadingOverrideAtom,
  wingMaxThicknessStationAtom,
  wingSectionNameAtom,
} from "../../domain/atoms";
import { airfoilName, airfoilSection, isAirfoil } from "../../domain/airfoil";
import {
  PERFORMANCE_TARGET_DEFAULTS,
  PERFORMANCE_TARGETS_KEY,
} from "../../domain/performanceTargets";
import { isUnmannedType } from "../../domain/projects";
import { usePersistentState } from "../../hooks/usePersistentState";

const OPTIMIZER_METRICS: readonly (ParetoMetric & {
  id: keyof AviationObjectiveMetrics;
})[] = [
  {
    id: "mtowLb",
    label: "Takeoff weight",
    unit: "lb",
    better: -1,
    decimals: 0,
  },
  {
    id: "requiredPowerHp",
    label: "Required power",
    unit: "hp",
    better: -1,
    decimals: 0,
  },
  {
    id: "fuelWeightLb",
    label: "Fuel weight",
    unit: "lb",
    better: -1,
    decimals: 0,
  },
  { id: "ldMax", label: "Best lift to drag", unit: "", better: 1, decimals: 1 },
  { id: "wingspanFt", label: "Wingspan", unit: "ft", better: -1, decimals: 1 },
];

const EVALUATION_OPTIONS = [
  { value: "80", label: "80" },
  { value: "160", label: "160" },
  { value: "300", label: "300" },
] as const;

const AIRFOIL_OPTIONS = [
  { value: "vary", label: "Try others" },
  { value: "keep", label: "Keep mine" },
] as const;

const APPLY_BUTTON =
  "min-h-[34px] rounded-md bg-attention px-3.5 text-copy font-semibold text-ink hover:bg-attention-hover active:bg-attention focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

const REQUIRED_QUANTITIES: readonly (readonly [string, string])[] = [
  ["mtowLb", "takeoff weight"],
  ["designRangeKm", "design range"],
  ["stallSpeedKcas", "stall speed"],
  ["vmaxKnots", "maximum speed"],
  ["aspectRatio", "aspect ratio"],
  ["clMax", "maximum lift coefficient"],
  ["cd0", "zero-lift drag"],
  ["oswaldEfficiency", "Oswald efficiency"],
  ["cruiseAltitudeFt", "cruise altitude"],
  ["cruiseSpeedKnots", "cruise speed"],
  ["propEfficiencyCruise", "cruise propeller efficiency"],
  ["propEfficiencyClimb", "climb propeller efficiency"],
  ["propEfficiencyTakeoff", "takeoff propeller efficiency"],
  ["engineCount", "engine count"],
  ["powerLoading", "power loading"],
  ["takeoffGearDrag", "takeoff gear drag"],
  ["rollingFriction", "rolling friction"],
  ["taxiFraction", "taxi weight fraction"],
  ["climbFraction", "climb weight fraction"],
  ["passengerCount", "passenger count"],
  ["taperRatio", "taper ratio"],
  ["sweepQuarterChordDeg", "wing sweep"],
  ["emptyWeightFraction", "empty weight fraction"],
  ["fuelFraction", "fuel fraction"],
];

const chartMetrics = (metrics: AviationObjectiveMetrics) =>
  Object.fromEntries(OPTIMIZER_METRICS.map(({ id }) => [id, metrics[id]]));

function Problem({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="m-0 max-w-[80ch] rounded-lg bg-accent-wash px-5 py-3 text-accent-dark"
    >
      {children}
    </p>
  );
}

const formatInt = (v: number) =>
  Math.round(v).toLocaleString("en-US").replace("-", "−");

const formatFixed = (v: number, digits: number) =>
  v
    .toLocaleString("en-US", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })
    .replace("-", "−");

const sectionDigits = (name: string) => name.trim().replace(/^naca[\s-]*/i, "");

/** Shared choices an applied design settles, for putting them back. */
const SETTLED = [
  mtowLbAtom,
  emptyWeightFractionAtom,
  fuelFractionAtom,
  cruiseFractionAtom,
  wingLoadingOverrideAtom,
  powerLoadingAtom,
  aspectRatioAtom,
  taperRatioAtom,
  cd0Atom,
  clMaxAtom,
  oswaldEfficiencyAtom,
  wingSectionNameAtom,
  thicknessToChordAtom,
  sectionMomentCoefficientAtom,
  wingMaxThicknessStationAtom,
  // Last, because writing a value confirms it.
  quantityStatusesAtom,
  committedStagesAtom,
] as const;

type Store = ReturnType<typeof useStore>;

/** Writes a found design to its owning sheets and returns the way back. */
function applyDesign(store: Store, { design, metrics }: AviationCandidate) {
  const back = SETTLED.map((target) => {
    const settled = target as WritableAtom<unknown, [unknown], unknown>;
    const before = store.get(settled);
    return () => store.set(settled, before);
  });
  store.set(mtowLbAtom, metrics.mtowLb);
  store.set(emptyWeightFractionAtom, metrics.emptyWeightFraction);
  store.set(fuelFractionAtom, metrics.fuelFraction);
  store.set(cruiseFractionAtom, metrics.cruiseFraction);
  store.set(wingLoadingOverrideAtom, design.wingLoadingLbPerFt2);
  store.set(powerLoadingAtom, design.powerLoadingLbPerHp);
  store.set(aspectRatioAtom, design.aspectRatio);
  store.set(taperRatioAtom, design.taperRatio);
  store.set(cd0Atom, metrics.cd0);
  store.set(clMaxAtom, metrics.clMax);
  store.set(oswaldEfficiencyAtom, metrics.oswaldEfficiency);
  const section = airfoilSection(design.airfoil);
  store.set(wingSectionNameAtom, section.name);
  store.set(thicknessToChordAtom, section.thicknessToChord);
  store.set(
    sectionMomentCoefficientAtom,
    section.theory.momentCoefficientQuarterChord
  );
  store.set(wingMaxThicknessStationAtom, section.maxThicknessPosition);
  store.set(committedStagesAtom, (now) => ({ ...now, wingAndAirfoil: false }));
  return () => back.forEach((restore) => restore());
}

const TABLE_ROWS = 12;
const columnHelper = createColumnHelper<AviationCandidate>();

function ParetoCandidatesTable({
  candidates,
  selectedId,
  onSelect,
}: {
  candidates: AviationCandidate[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const [sorting, setSorting] = useState<SortingState>([
    { id: "mtowLb", desc: false },
  ]);

  const columns = useMemo(
    () => [
      columnHelper.accessor("index", {
        header: "Design",
        cell: ({ getValue, row }) => (
          <button
            type="button"
            aria-pressed={row.original.id === selectedId}
            onClick={() => onSelect(row.original.id)}
            className="rounded underline decoration-ink-faint underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            Design {getValue()}
          </button>
        ),
      }),
      columnHelper.accessor((row) => row.design.airfoil, {
        id: "airfoil",
        header: "Airfoil",
        cell: (info) => airfoilName(info.getValue()),
      }),
      columnHelper.accessor((row) => row.design.aspectRatio, {
        id: "aspectRatio",
        header: "Aspect ratio",
        cell: (info) => formatFixed(info.getValue(), 1),
      }),
      columnHelper.accessor((row) => row.metrics.mtowLb, {
        id: "mtowLb",
        header: "Weight (lb)",
        cell: (info) => formatInt(info.getValue()),
      }),
      columnHelper.accessor((row) => row.metrics.requiredPowerHp, {
        id: "requiredPowerHp",
        header: "Power (hp)",
        cell: (info) => formatInt(info.getValue()),
      }),
      columnHelper.accessor((row) => row.metrics.fuelWeightLb, {
        id: "fuelWeightLb",
        header: "Fuel (lb)",
        cell: (info) => formatInt(info.getValue()),
      }),
      columnHelper.accessor((row) => row.metrics.wingspanFt, {
        id: "wingspanFt",
        header: "Span (ft)",
        cell: (info) => formatFixed(info.getValue(), 1),
      }),
    ],
    [onSelect, selectedId]
  );

  const table = useReactTable({
    data: candidates,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getRowId: (row) => row.id,
  });

  return (
    <Panel
      title="Competing designs"
      hint={{
        body: `No design found beats any of these on weight, power, fuel, lift to drag and span together. The first ${TABLE_ROWS} show in the order chosen.`,
      }}
      flush
    >
      <div className="relative overflow-x-auto">
        <table
          className={`${TABLE.table} text-right [&_td:first-child]:text-left [&_th:first-child]:text-left`}
        >
          <thead className={TABLE.head}>
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => (
                  <th
                    key={header.id}
                    scope="col"
                    aria-sort={
                      { asc: "ascending", desc: "descending", none: "none" }[
                        header.column.getIsSorted() || "none"
                      ] as "ascending" | "descending" | "none"
                    }
                  >
                    <button
                      type="button"
                      onClick={header.column.getToggleSortingHandler()}
                      className="inline-flex items-center gap-1 font-medium text-ink-muted hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                    >
                      {flexRender(
                        header.column.columnDef.header,
                        header.getContext()
                      )}
                      {header.column.getIsSorted() === "asc"
                        ? " ↑"
                        : header.column.getIsSorted() === "desc"
                          ? " ↓"
                          : ""}
                    </button>
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody className={TABLE.body}>
            {table
              .getRowModel()
              .rows.slice(0, TABLE_ROWS)
              .map((row) => {
                const isSelected = row.original.id === selectedId;
                return (
                  <tr
                    key={row.id}
                    onClick={() => onSelect(row.original.id)}
                    className={`cursor-pointer transition-colors hover:bg-studio-fill/70 ${
                      isSelected ? TABLE.chosen : ""
                    }`}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id}>
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext()
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/** The rows of the comparison, choices first and then what follows. */
function changesBetween(
  base: AviationOptimizerResult["baseline"],
  found: AviationCandidate
): ChangeRow[] {
  const number = (
    label: string,
    current: number,
    next: number,
    digits: number,
    unit = ""
  ): ChangeRow => {
    const text = (value: number) =>
      `${formatFixed(value, digits)}${unit ? ` ${unit}` : ""}`;
    return {
      id: label,
      label,
      current: text(current),
      next: text(next),
      change: signed(next - current, digits, unit),
    };
  };
  const [a, b] = [base.design, found.design];
  const [m, n] = [base.metrics, found.metrics];
  return [
    number(
      "Wing loading",
      a.wingLoadingLbPerFt2,
      b.wingLoadingLbPerFt2,
      1,
      "lb/ft²"
    ),
    number("Aspect ratio", a.aspectRatio, b.aspectRatio, 1),
    number("Taper ratio", a.taperRatio, b.taperRatio, 2),
    number(
      "Power loading",
      a.powerLoadingLbPerHp,
      b.powerLoadingLbPerHp,
      1,
      "lb/hp"
    ),
    {
      id: "airfoil",
      label: "Airfoil",
      current: airfoilName(a.airfoil),
      next: airfoilName(b.airfoil),
      change: a.airfoil === b.airfoil ? "None" : null,
    },
    number("Takeoff weight", m.mtowLb, n.mtowLb, 0, "lb"),
    number("Required power", m.requiredPowerHp, n.requiredPowerHp, 0, "hp"),
    number("Wing weight", m.wingWeightLb, n.wingWeightLb, 0, "lb"),
    number("Fuel weight", m.fuelWeightLb, n.fuelWeightLb, 0, "lb"),
    number("Wing area", m.wingAreaFt2, n.wingAreaFt2, 0, "ft²"),
    number("Wingspan", m.wingspanFt, n.wingspanFt, 1, "ft"),
    number("Best lift to drag", m.ldMax, n.ldMax, 1),
  ];
}

/** Where a design sits in the search. Wing loading ends at the stall limit. */
const searchedRanges = (
  bounds: AviationSearchBounds,
  { design }: AviationCandidate
): SearchedRange[] => {
  const range = (
    label: string,
    value: number,
    [low, high]: [number, number]
  ) => ({
    label,
    value,
    low,
    high,
  });
  return [
    {
      ...range("Wing loading", design.wingLoadingLbPerFt2, bounds.wingLoading),
      realLimit: "high",
    },
    range("Aspect ratio", design.aspectRatio, bounds.aspectRatio),
    {
      ...range("Taper ratio", design.taperRatio, bounds.taperRatio),
      realLimit: bounds.taperRatio[1] === 1 ? "high" : undefined,
    },
    range("Power to weight", design.powerToWeightHpPerLb, bounds.powerToWeight),
  ];
};

interface Applied {
  id: string;
  /** The question the results on screen answer, kept until a new search. */
  request: AviationOptimizerRequest;
  undo: () => void;
}

export default function DesignOptimizer() {
  const store = useStore();
  const aircraftType = useAtomValue(aircraftTypeAtom);
  const { electric } = useAtomValue(crewedPropulsionAtom);
  const pax = useAtomValue(passengerCountAtom);
  const crew = useAtomValue(pilotCountAtom);
  const payloadLb = useAtomValue(cargoPayloadLbAtom);
  const rangeKm = useAtomValue(designRangeKmAtom);
  const altitudeFt = useAtomValue(cruiseAltitudeFtAtom);
  const cruiseSpeedKnots = useAtomValue(cruiseSpeedKnotsAtom);
  const engineCount = useAtomValue(engineCountAtom);
  const stallSpeedKcas = useAtomValue(stallSpeedKcasAtom);
  const vmaxKnots = useAtomValue(vmaxKnotsAtom);
  const mtowLb = useAtomValue(mtowLbAtom);
  const emptyWeightFraction = useAtomValue(emptyWeightFractionAtom);
  const fuelFraction = useAtomValue(fuelFractionAtom);
  const clMax = useAtomValue(clMaxAtom);
  const cd0 = useAtomValue(cd0Atom);
  const oswaldEfficiency = useAtomValue(oswaldEfficiencyAtom);
  const aspectRatio = useAtomValue(aspectRatioAtom);
  const taperRatio = useAtomValue(taperRatioAtom);
  const sweepQuarterChordDeg = useAtomValue(sweepQuarterChordDegAtom);
  const wingLoading = useAtomValue(wingLoadingAtom);
  const powerLoading = useAtomValue(powerLoadingAtom);
  const propEfficiencyCruise = useAtomValue(propEfficiencyCruiseAtom);
  const propEfficiencyClimb = useAtomValue(propEfficiencyClimbAtom);
  const propEfficiencyTakeoff = useAtomValue(propEfficiencyTakeoffAtom);
  const takeoffGearDrag = useAtomValue(takeoffGearDragAtom);
  const rollingFriction = useAtomValue(rollingFrictionAtom);
  const taxiFraction = useAtomValue(taxiFractionAtom);
  const climbFraction = useAtomValue(climbFractionAtom);
  const sectionName = useAtomValue(wingSectionNameAtom);
  const committed = useAtomValue(committedStagesAtom);
  const statuses = useAtomValue(quantityStatusesAtom);
  const [targets] = usePersistentState(
    PERFORMANCE_TARGETS_KEY,
    PERFORMANCE_TARGET_DEFAULTS
  );

  const [evaluations, setEvaluations] = useState<string>("160");
  const [seed, setSeed] = useState<string>("42");
  const [varyAirfoil, setVaryAirfoil] = useState(true);
  const [xMetricId, setXMetricId] = useState("mtowLb");
  const [yMetricId, setYMetricId] = useState("requiredPowerHp");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [applied, setApplied] = useState<Applied | null>(null);

  const refusal = isUnmannedType(aircraftType)
    ? "Unmanned aircraft are searched in the Drones workspace."
    : isUnpoweredCategory(aircraftType)
      ? "Aircraft without an engine are not covered."
      : isJetCategory(aircraftType) || electric
        ? "Jets and electric aircraft are not covered."
        : null;

  const airfoil = sectionDigits(sectionName ?? "");
  const waiting = [
    // The search sizes the power itself, so it does not need an engine yet.
    ...upstreamWaiting({
      committed,
      engine: null,
      quantities: REQUIRED_QUANTITIES,
      stages: ["mtow", "sref"],
      statuses,
    }).filter(({ need }) => need !== "engine"),
    ...(isAirfoil(airfoil)
      ? []
      : [
          {
            path: "wing-and-airfoil",
            need: "a Clark Y or NACA 4- or 5-digit airfoil",
          },
        ]),
  ];

  const seedNumber = Number(seed);
  const validSeed =
    seed.trim() !== "" && Number.isInteger(seedNumber) && seedNumber >= 0;

  const live: AviationOptimizerRequest | null =
    refusal || waiting.length || !validSeed
      ? null
      : {
          mission: {
            aircraftType,
            pax,
            crew,
            payloadLb,
            rangeKm,
            altitudeFt,
            serviceCeilingFt: targets.serviceCeiling,
            cruiseSpeedKnots,
            engineCount,
          },
          requirements: {
            stallSpeedKcas,
            vmaxKnots,
            takeoffRunFt: targets.takeoffRun,
            takeoffSpeedKnots: targets.takeoffSpeed,
            rateOfClimbFpm: targets.rateOfClimb,
            ceilingRateOfClimbFpm: targets.ceilingRoc,
          },
          baseline: {
            mtowLb,
            emptyWeightFraction,
            fuelFraction,
            wingLoadingLbPerFt2: wingLoading,
            aspectRatio,
            taperRatio,
            sweepQuarterChordDeg,
            powerToWeightHpPerLb: 1 / powerLoading,
            airfoil,
            clMax,
            cd0,
            oswaldEfficiency,
            propEfficiencyCruise,
            propEfficiencyClimb,
            propEfficiencyTakeoff,
            takeoffGearDrag,
            rollingFriction,
            taxiFraction,
            climbFraction,
          },
          varyAirfoil,
          evaluations: Number(evaluations),
          seed: seedNumber,
        };
  const request = applied?.request ?? live;
  const restart = () => {
    setApplied(null);
    setSelectedId(null);
  };

  const { href } = useContext(SheetShell);

  const query = useQuery({
    queryKey: ["aviation-optimizer", request],
    queryFn: () => getCalculationClient().optimizeAviationDesign(request!),
    enabled: request !== null,
    staleTime: 5 * 60 * 1000,
    retry: 0,
    refetchOnWindowFocus: false,
  });

  const data = query.data ?? null;

  const selected =
    data?.candidates.find(({ id }) => id === selectedId) ??
    data?.pareto[0] ??
    null;

  const paretoPoints = useMemo<ParetoPoint[]>(
    () =>
      (data?.candidates ?? []).map(({ id, index, design, metrics }) => ({
        id,
        label: `Design ${index}`,
        summary: `${airfoilName(design.airfoil)}, aspect ratio ${design.aspectRatio.toFixed(1)}`,
        metrics: chartMetrics(metrics),
      })),
    [data]
  );

  const lightest = data?.pareto[0]?.metrics.mtowLb ?? null;
  const lowestPower = data?.pareto.length
    ? Math.min(...data.pareto.map(({ metrics }) => metrics.requiredPowerHp))
    : null;
  const saving =
    data && lightest !== null
      ? Math.round(data.baseline.metrics.mtowLb - lightest)
      : 0;

  let title = "Design optimizer";
  if (data && lightest === null) title = "No design meets every limit";
  else if (data)
    title =
      saving > 0
        ? `Takeoff weight can fall by ${formatInt(saving)} lb`
        : "No lighter design found";

  const refusalRows = data
    ? Object.entries(data.refused).sort(([, a], [, b]) => b - a)
    : [];

  return (
    <SheetFrame
      title={title}
      results={[
        {
          label: "Within every limit",
          value: data ? `${data.feasibleCount} of ${data.tried}` : null,
        },
        {
          label: "Lightest",
          value: lightest === null ? null : `${formatInt(lightest)} lb`,
        },
        {
          label: "Lowest power",
          value: lowestPower === null ? null : `${formatInt(lowestPower)} hp`,
        },
      ]}
      entries={
        <>
          <Choice
            label="Designs to try"
            options={EVALUATION_OPTIONS}
            value={evaluations}
            onChange={(next) => {
              setEvaluations(next);
              restart();
            }}
          />
          <Choice
            label="Airfoil"
            options={AIRFOIL_OPTIONS}
            value={varyAirfoil ? "vary" : "keep"}
            onChange={(next) => {
              setVaryAirfoil(next === "vary");
              restart();
            }}
          />
          <div className="flex items-center justify-between gap-3 px-5 py-1.5">
            <span className="flex items-center gap-2">
              <label htmlFor="optimizer-seed" className="font-medium text-ink">
                Repeat number
              </label>
              <Hint
                inputId="optimizer-seed"
                spec={{
                  label: "Repeat number",
                  body: "The same number on the same design gives the same search. Change it to try other designs.",
                }}
              />
            </span>
            <input
              id="optimizer-seed"
              type="text"
              inputMode="numeric"
              value={seed}
              aria-invalid={!validSeed}
              onChange={(event) => {
                setSeed(event.target.value);
                restart();
              }}
              className="min-h-[32px] w-[84px] border-b border-dashed border-ink-muted bg-transparent py-1 text-right text-copy font-semibold text-ink outline-none focus-visible:border-solid focus-visible:border-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink aria-[invalid=true]:border-accent aria-[invalid=true]:bg-accent-wash aria-[invalid=true]:px-2"
            />
          </div>
        </>
      }
    >
      {refusal ? (
        <p role="status" className="m-0 max-w-[80ch]">
          {refusal}
        </p>
      ) : waiting.length > 0 ? (
        <Blocked waiting={waiting} />
      ) : !validSeed ? (
        <Problem>Enter a whole repeat number of 0 or more.</Problem>
      ) : query.error ? (
        <Problem>
          {query.error instanceof AviationOptimizerError
            ? query.error.message
            : "The search stopped on an error. Change an entry to retry."}
        </Problem>
      ) : !data ? (
        <p role="status" className="m-0">
          Searching…
        </p>
      ) : (
        <>
          {data.baseline.feasible ? null : (
            <Problem>
              Current design:{" "}
              {data.baseline.violations.join(", ").toLowerCase()}.
            </Problem>
          )}
          {request &&
          Math.abs(data.baseline.metrics.mtowLb - request.baseline.mtowLb) >
            1 ? (
            <p className="m-0 rounded-lg bg-attention-wash px-5 py-3 text-ink-body">
              Later sheets still use {formatInt(request.baseline.mtowLb)} lb.{" "}
              {href ? (
                <Link className="text-ink underline" to={href("mtow")}>
                  Update takeoff weight
                </Link>
              ) : null}
            </p>
          ) : null}

          {paretoPoints.length > 0 ? (
            <ParetoChart
              title="Designs within every limit"
              help="Wing loading, aspect ratio, taper and power move up to 40% from the current design, by differential evolution. Wing weight follows its shape by Raymer Eq. 15.46, or 15.25 for transports, at the least load factor FAR 23.337 or 25.337 allows. Airfoil drag assumes smooth air (Ncrit 9)."
              metrics={OPTIMIZER_METRICS}
              xMetricId={xMetricId}
              yMetricId={yMetricId}
              onChangeX={setXMetricId}
              onChangeY={setYMetricId}
              points={paretoPoints}
              baseline={{ metrics: chartMetrics(data.baseline.metrics) }}
              selectedId={selected?.id ?? null}
              onSelect={setSelectedId}
            />
          ) : null}

          {selected ? (
            <Panel
              title={`Design ${selected.index}`}
              aside={
                applied ? null : (
                  <button
                    type="button"
                    className={APPLY_BUTTON}
                    onClick={() =>
                      live &&
                      setApplied({
                        id: selected.id,
                        request: live,
                        undo: applyDesign(store, selected),
                      })
                    }
                  >
                    Apply design {selected.index}
                  </button>
                )
              }
              flush
            >
              {applied ? (
                <div
                  role="status"
                  className="flex flex-wrap items-center justify-between gap-3 px-5 pb-3"
                >
                  <span>
                    Design{" "}
                    {data.candidates.find(({ id }) => id === applied.id)?.index}{" "}
                    is now in use.
                  </span>
                  <span className="flex gap-2">
                    <button
                      type="button"
                      className={QUIET_BUTTON}
                      onClick={() => {
                        applied.undo();
                        setApplied(null);
                      }}
                    >
                      Undo
                    </button>
                    <button
                      type="button"
                      className={QUIET_BUTTON}
                      onClick={restart}
                    >
                      Search from this design
                    </button>
                  </span>
                </div>
              ) : null}
              <div className="px-5 pb-2 empty:hidden">
                <SearchEdge ranges={searchedRanges(data.bounds, selected)} />
              </div>
              <ChangeTable
                rows={changesBetween(data.baseline, selected)}
                nextLabel={`Design ${selected.index}`}
              />
            </Panel>
          ) : null}

          {data.pareto.length > 0 ? (
            <ParetoCandidatesTable
              candidates={data.pareto}
              selectedId={selected?.id ?? null}
              onSelect={setSelectedId}
            />
          ) : null}

          {refusalRows.length > 0 ? (
            <Panel title="Why designs were left out">
              <dl className="m-0 divide-y divide-studio-fill">
                {refusalRows.map(([reason, count]) => (
                  <div key={reason} className="flex justify-between gap-6 py-2">
                    <dt>{reason}</dt>
                    <dd className="m-0 font-medium text-ink">{count}</dd>
                  </div>
                ))}
              </dl>
            </Panel>
          ) : null}
        </>
      )}
    </SheetFrame>
  );
}
