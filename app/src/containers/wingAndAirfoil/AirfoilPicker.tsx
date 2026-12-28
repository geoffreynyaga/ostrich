/*
 * Airfoil picker.
 *
 * NACA sections are *generated*, not fetched: the 4- and 5-digit families are
 * closed form, so any valid designation works and there is no catalogue
 * ceiling. Type a designation the list does not offer and it is built anyway.
 * The Clark Y has no equation, so it comes from a published table.
 *
 * The catalogue supplies tunnel data. The separate NeuralFoil analysis
 * predicts section coefficients locally and never changes the applied data.
 * Thin-airfoil theory has no stall, so it has no CL max; where a section has
 * measured coefficients the catalogue names the source, and where it does not
 * the picker says so rather than showing a number nobody measured.
 */
import {
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQuery } from "@tanstack/react-query";

import { airfoilKeys, TunnelSection } from "../../api/airfoils";
import { getCalculationClient } from "../../api/client";
import {
  SectionAnalysis,
  type SectionCruise,
} from "../../components/airfoils/SectionAnalysis";
import { Panel } from "../../components/sheet/Panel";
import { QUIET_BUTTON } from "../../components/sheet/quietButton";
import { ValueRow } from "../../components/sheet/ValueRow";
import {
  airfoilName,
  airfoilSection,
  CLARK_Y,
  DEFAULT_WING_AIRFOIL,
  isAirfoil,
  type AirfoilSection,
} from "../../domain/airfoil";
import { standardDesignations } from "../../domain/naca";

const nf = (value: number, digits = 4) => {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value);
};

function SectionPlot({ section }: { section: AirfoilSection }) {
  const { upperX, upperY, lowerX, lowerY, camberX, camberY } =
    section.coordinates;

  const outline = useMemo(() => {
    const pt = (x: number, y: number) =>
      `${(x * 100).toFixed(3)},${(-y * 100).toFixed(3)}`;
    const upper = upperX.map((x, i) => pt(x, upperY[i]));
    const lower = lowerX.map((x, i) => pt(x, lowerY[i])).reverse();
    return `M ${upper.join(" L ")} L ${lower.join(" L ")} Z`;
  }, [upperX, upperY, lowerX, lowerY]);

  const camber = useMemo(
    () =>
      `M ${camberX
        .map(
          (x, i) => `${(x * 100).toFixed(3)},${(-camberY[i] * 100).toFixed(3)}`
        )
        .join(" L ")}`,
    [camberX, camberY]
  );

  return (
    <svg
      aria-label={`${section.name} outline`}
      className="block w-full text-ink"
      role="img"
      viewBox="-2 -16 104 28"
    >
      <path
        className="fill-studio-canvas"
        d={outline}
        stroke="currentColor"
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
      />
      <path
        className="text-ink-faint"
        d="M 0 0 H 100"
        stroke="currentColor"
        vectorEffect="non-scaling-stroke"
      />
      {section.symmetric ? null : (
        <path
          className="text-ink-muted"
          d={camber}
          fill="none"
          stroke="currentColor"
          strokeDasharray="4 4"
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  );
}

export interface AirfoilSelection {
  sectionLiftSlopePerDeg: number;
  zeroLiftAlphaDeg: number;
  sectionMomentSlope: number;
  thicknessToChord: number;
  maxThicknessStation: number;
  clmaxAtRe3M?: number;
  clmaxAtRe6M?: number;
}

/** The two most often wanted come first. */
const FIRST = [CLARK_Y, "4412"];
const DESIGNATIONS = [
  ...FIRST,
  ...standardDesignations().filter((name) => !FIRST.includes(name)),
];

const INK_BUTTON =
  "inline-flex min-h-[34px] items-center justify-center rounded-md bg-ink px-3.5 text-copy font-medium text-white hover:bg-ink-body active:bg-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

const SUGGESTED = airfoilName(DEFAULT_WING_AIRFOIL);

/** The id of the search field, so the sheet can lead a person to it. */
export const AIRFOIL_SEARCH_ID = "airfoil-search";

/** The designation in the name of a section, or null without a name. */
const designationOf = (name: string | null | undefined) => {
  if (!name) return null;
  return isAirfoil(name) ? airfoilSection(name).designation : name;
};

/** Why a designation cannot be drawn. */
const reasonAgainst = (term: string) => {
  try {
    airfoilSection(term);
    return null;
  } catch (error) {
    return (error as Error).message;
  }
};

export default function AirfoilPicker({
  applied,
  typed = false,
  requested,
  onApply,
  cruise,
  missingCruise,
}: {
  /** Name of the airfoil the wing uses, once one was picked here. */
  applied: string | null;
  /** The airfoil values were entered by hand instead. */
  typed?: boolean;
  /** Name of an airfoil another sheet chose, to be taken over here. */
  requested?: string | null;
  onApply: (selection: AirfoilSelection, name: string) => void;
  /** Confirmed cruise conditions for NeuralFoil analysis, or null if unresolved. */
  cruise?: SectionCruise | null;
  missingCruise?: ReactNode;
}) {
  const [term, setTerm] = useState("");
  const [chosen, setChosen] = useState(
    () =>
      designationOf(requested ?? applied) ?? (typed ? "" : DEFAULT_WING_AIRFOIL)
  );
  // The list is a few hundred rows, so keep typing responsive.
  const deferredTerm = useDeferredValue(term);

  /** Which sections have tunnel data. Optional: the picker works without it. */
  const catalog = useQuery({
    queryKey: airfoilKeys.catalog,
    queryFn: () => getCalculationClient().airfoilCatalog(),
    staleTime: Infinity,
    retry: false,
  });

  const measured = useMemo(() => {
    const map = new Map<string, TunnelSection>();
    (catalog.data ?? []).forEach((row) => map.set(row.designation, row));
    return map;
  }, [catalog.data]);

  const matches = useMemo(() => {
    const needle = deferredTerm
      .trim()
      .replace(/^naca[\s-]*/i, "")
      .toLowerCase();
    const rows =
      needle === ""
        ? DESIGNATIONS
        : DESIGNATIONS.filter((d) =>
            [d, airfoilName(d).toLowerCase()].some((name) =>
              name.includes(needle)
            )
          );
    // A designation the list does not carry is still generatable.
    if (needle !== "" && rows.length === 0 && isAirfoil(needle)) {
      return [needle];
    }
    return rows.slice(0, 400);
  }, [deferredTerm]);

  const section = useMemo(() => {
    try {
      return airfoilSection(chosen);
    } catch {
      return null;
    }
  }, [chosen]);

  const tunnel = section ? measured.get(section.designation) : undefined;

  const typedButUnbuildable =
    term.trim() !== "" && matches.length === 0 && !isAirfoil(term);

  const apply = (section: AirfoilSection) => {
    const tunnel = measured.get(section.designation);
    // Measurements beat theory wherever the catalogue has them.
    const clMaxAt = (re: number) =>
      tunnel?.reynolds.find((row) => Math.abs(row.reynolds - re) < 1)?.cl_max;
    onApply(
      {
        sectionLiftSlopePerDeg:
          tunnel?.lift_slope_per_deg ?? section.theory.liftSlopePerDeg,
        zeroLiftAlphaDeg:
          tunnel?.zero_lift_alpha_deg ?? section.theory.zeroLiftAlphaDeg,
        sectionMomentSlope: section.theory.momentCoefficientQuarterChord,
        thicknessToChord: section.thicknessToChord,
        maxThicknessStation: section.maxThicknessPosition,
        clmaxAtRe3M: clMaxAt(3e6),
        clmaxAtRe6M: clMaxAt(6e6),
      },
      section.name
    );
  };

  const takeOver = useEffectEvent((name: string) =>
    apply(airfoilSection(name))
  );
  useEffect(() => {
    if (requested && !catalog.isPending) takeOver(requested);
  }, [requested, catalog.isPending]);

  const byHand = typed ? "The wing uses the values you entered" : undefined;
  const inUse = section !== null && section.name === applied;
  const unchosen = !applied && !requested && !typed;

  return (
    <Panel
      id="airfoil-catalogue"
      title="Airfoil"
      aside={applied ? `The wing uses ${applied}` : byHand}
      hint={{
        body: "Select an airfoil to see it, then use it on the wing. You can also type its values under Airfoil in the entries. Airfoils are drawn from their designation, so any valid 4- or 5-digit one works. The Clark Y is drawn from a published table. The coefficients come from thin-airfoil theory, which has no stall and so gives no CL max.",
        cite: `Abbott & von Doenhoff, Theory of Wing Sections; ${airfoilSection(CLARK_Y).source}`,
      }}
    >
      {unchosen ? (
        <p className="-mx-5 mb-3 mt-1 bg-attention-wash px-5 py-3 text-ink-body">
          <strong className="font-semibold text-ink">
            The wing has no airfoil yet.
          </strong>{" "}
          Stall speed, lift and drag depend on it. {SUGGESTED} is suggested. Use
          it, or pick another.
        </p>
      ) : null}
      <div className="grid gap-x-8 gap-y-4 pt-1 md:grid-cols-[180px_minmax(0,1fr)]">
        <div className="min-w-0">
          <label className="sr-only" htmlFor={AIRFOIL_SEARCH_ID}>
            Search or type a designation
          </label>
          <input
            autoComplete="off"
            className="min-h-[36px] w-full border-b border-dashed border-ink-muted bg-transparent text-copy text-ink outline-none placeholder:text-ink-muted focus-visible:border-solid focus-visible:border-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink"
            id={AIRFOIL_SEARCH_ID}
            onChange={(event) => setTerm(event.target.value)}
            placeholder="Search, or type 4412"
            type="search"
            value={term}
          />
          <ul className="m-0 mt-2 max-h-[300px] list-none overflow-y-auto p-0">
            {matches.map((designation) => {
              const name = airfoilName(designation);
              const used = applied === name;
              const shown =
                designation === chosen
                  ? "bg-studio-fill font-medium text-ink"
                  : "text-ink-body hover:bg-studio-fill";
              return (
                <li key={designation}>
                  <button
                    aria-pressed={designation === chosen}
                    className={`flex min-h-[32px] w-full items-center justify-between gap-2 rounded-md px-2.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink ${
                      used ? "bg-ink font-medium text-white" : shown
                    }`}
                    onClick={() => setChosen(designation)}
                    type="button"
                  >
                    {name}{" "}
                    {used ||
                    measured.has(designation) ||
                    (unchosen && designation === DEFAULT_WING_AIRFOIL) ? (
                      <span className="text-small font-normal">
                        {used
                          ? "In use"
                          : unchosen && designation === DEFAULT_WING_AIRFOIL
                            ? "Provisional"
                            : "Tested"}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
            {typedButUnbuildable ? (
              <li className="px-2.5 py-2 text-small">{reasonAgainst(term)}</li>
            ) : null}
          </ul>
        </div>

        {section === null ? (
          <p className="m-0">Pick an airfoil from the list.</p>
        ) : (
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <h3 className="m-0 text-copy font-semibold text-ink">
                  {section.name}
                </h3>
                <span className="text-ink-muted">
                  {inUse ? "In use on the wing" : "Preview, not on the wing"}
                </span>
              </div>
              <button
                className={inUse ? QUIET_BUTTON : INK_BUTTON}
                onClick={() => apply(section)}
                type="button"
              >
                {inUse ? "Reload its values" : "Use this airfoil"}
              </button>
            </div>
            <SectionPlot section={section} />
            <dl className="m-0 mt-2 grid gap-x-8 xl:grid-cols-2">
              <ValueRow
                hint={{
                  body: "Maximum thickness over chord. Exact from the designation of a NACA airfoil, and measured from the table of the Clark Y.",
                }}
                id="af-tc"
                label="Thickness ratio"
                value={nf(section.thicknessToChord, 3)}
              />
              <ValueRow
                hint={{
                  body: "Where along the chord the airfoil is thickest. The drag form factor asks for it.",
                }}
                id="af-xcm"
                label="Thickest point"
                value={nf(section.maxThicknessPosition, 3)}
              />
              <ValueRow
                hint={{
                  body: "Maximum camber over chord, and where along the chord it sits.",
                }}
                id="af-camber"
                label="Camber"
                value={
                  section.symmetric
                    ? "None"
                    : `${nf(section.maxCamber, 3)} at ${nf(section.maxCamberPosition, 2)}`
                }
              />
              {section.designLiftCoefficient === null ? null : (
                <ValueRow
                  hint={{
                    body: "Design lift coefficient, from the first digit of a 5-digit designation.",
                  }}
                  id="af-designcl"
                  label="Design lift coefficient"
                  value={nf(section.designLiftCoefficient, 2)}
                />
              )}
              <ValueRow
                hint={{
                  body: "Angle of attack at which the airfoil makes no lift, by thin-airfoil theory over the camber line.",
                  cite: "Thin-airfoil theory, which reads slightly high",
                }}
                id="af-azl"
                label="Zero-lift angle"
                value={`${nf(section.theory.zeroLiftAlphaDeg, 2)}°`}
              />
              <ValueRow
                hint={{
                  body: "Pitching moment about the quarter chord. The 230 mean line is near zero, which is why it was used so widely.",
                }}
                id="af-cm"
                label="Pitching moment"
                value={nf(section.theory.momentCoefficientQuarterChord, 4)}
              />
              <ValueRow
                hint={{
                  body: "Thin-airfoil theory gives 2π per radian for every airfoil.",
                }}
                id="af-cla"
                label="Lift slope"
                value={`${nf(section.theory.liftSlopePerDeg, 4)} per degree`}
              />
              {tunnel?.reynolds.map((row) => (
                <ValueRow
                  hint={{
                    body: `Measured maximum lift at Reynolds ${nf(row.reynolds / 1e6, 0)} million. Theory cannot give this.`,
                    cite: tunnel.source,
                  }}
                  id={`af-clmax-${row.reynolds}`}
                  key={row.reynolds}
                  label={`CL max at Reynolds ${nf(row.reynolds / 1e6, 0)} million`}
                  value={nf(row.cl_max, 2)}
                />
              ))}
            </dl>
            <p className="m-0 mt-2 text-small text-ink-muted">
              {tunnel
                ? (tunnel.warnings[0] ??
                  `Measured coefficients from ${tunnel.source}.`)
                : "No wind tunnel data for this airfoil, so there is no CL max. Read one from a tunnel report before sizing on it."}
            </p>
            <SectionAnalysis
              designation={section.designation}
              cruise={cruise}
              missingCruise={missingCruise}
            />
          </div>
        )}
      </div>
    </Panel>
  );
}
