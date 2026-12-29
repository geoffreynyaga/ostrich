import { useAtomValue } from "jotai";
import { useMemo } from "react";

import { Hint, type HintSpec } from "../../components/sheet/Hint";
import { GRAVITY_MPS2 } from "../../domain/constants";
import { selectedAirfoil } from "../model/airfoil";
import type { Geometry } from "../model/designFields";
import { balance, equipment, setupId } from "../model/equipment";
import { MAX_LIFT } from "../model/evidenceFields";
import { readNumber, toText } from "../model/fields";
import type { Point } from "../model/mesh";
import { stallOrder } from "../model/stallOrder";
import { loadIn, solveLattice } from "../model/vortexLattice";
import { assemblyAtom } from "../state/studySession";
import { useStudy } from "../state/StudyProvider";
import type { LiftCurve } from "./AircraftScene";
import { PanelSection } from "./StepFrame";

const METHOD =
  "Gundlach, Designing Unmanned Aircraft Systems, §5.6.2; Bertin and Cummings, Aerodynamics for Engineers, vortex lattice method";
/** Tallest lift curve on the drawing, as a share of the span. */
const TALLEST = 0.16;

/** Lift and balance of the settled design in its first cruise leg. */
export function useCruiseLift(geometry: Geometry) {
  const { study, starts } = useStudy();
  const { draft } = study;
  const result = useAtomValue(assemblyAtom);
  const lattice = useMemo(() => solveLattice(geometry), [geometry]);
  return useMemo(() => {
    const ok = result.status === "ok" ? result : null;
    const leg = ok?.energy.packs[0].phases[0];
    const load =
      lattice && leg
        ? loadIn(
            lattice,
            geometry.liftingM2!,
            leg.massKg * GRAVITY_MPS2,
            leg.liftCoefficient
          )
        : null;
    const [cg, landingCg] = [false, true].map((landing) =>
      ok && draft.choices.equipmentSetup === setupId(draft)
        ? balance(equipment(draft, geometry, ok, landing, starts.preview))
        : null
    );

    let curves: LiftCurve[] | null = null;
    if (lattice && load) {
      const { strips } = lattice;
      const most = Math.max(...load.newtonsPerMetre.map(Math.abs));
      const scale = (TALLEST * geometry.spanM!) / most;
      curves = [...new Set(strips.map(({ surface }) => surface))].map((id) => ({
        id,
        points: strips.flatMap(({ surface, x, y, z, chord }, i) =>
          surface === id
            ? [
                {
                  at: [x + chord / 4, y, z] as Point,
                  heightM: load.newtonsPerMetre[i] * scale,
                },
              ]
            : []
        ),
      }));
    }
    const marks: { at: Point; text: string }[] = [];
    if (lattice)
      marks.push({ at: [lattice.neutralX, 0, 0], text: "Neutral point" });
    if (cg) marks.push({ at: cg, text: "Balance" });
    const airfoil = selectedAirfoil(draft);
    const maxLift = readNumber(draft, MAX_LIFT);
    return {
      // The rear wing carries most with the balance point furthest aft.
      stall:
        lattice &&
        cg &&
        landingCg &&
        maxLift.status === "ok" &&
        airfoil.isConfirmed
          ? stallOrder(
              geometry,
              lattice,
              Math.max(cg[0], landingCg[0]),
              maxLift.value,
              airfoil.section!.theory.momentCoefficientQuarterChord
            )
          : null,
      lattice,
      load,
      angleDeg:
        load && airfoil.isConfirmed
          ? load.angleDeg + airfoil.section!.theory.zeroLiftAlphaDeg
          : null,
      margin:
        lattice && cg && geometry.mac
          ? (lattice.neutralX - cg[0]) / geometry.mac.chord
          : null,
      curves,
      marks,
    };
  }, [draft, geometry, lattice, result, starts]);
}

const ROWS: Record<
  "neutral" | "margin" | "efficiency" | "angle" | "bending" | "stall",
  HintSpec
> = {
  neutral: {
    label: "Neutral point",
    body: "Where the lift from a change in angle acts, aft of the wing root leading edge. Wing and level tail only. The body and a forward propeller move it forward, and neither is counted.",
    cite: METHOD,
  },
  margin: {
    label: "Static margin",
    body: "How far the balance point sits ahead of the neutral point, as a share of the mean chord. A negative value is unstable without a flight controller.",
    typical: "5 to 15% for unmanned aircraft",
    formula: "(neutral point − balance point) ÷ mean chord",
    cite: "Gundlach, Designing Unmanned Aircraft Systems, §4",
  },
  efficiency: {
    label: "Span efficiency",
    body: "Induced drag of an elliptical wing of this span over that of this wing and tail. Friction is left out, so it is higher than the Oswald factor of a whole aircraft.",
    formula: "CL² ÷ (π × aspect ratio × induced drag coefficient)",
    cite: METHOD,
  },
  angle: {
    label: "Angle in cruise",
    body: "Angle of attack that carries the weight at the first cruise leg. It is measured from the line between the leading and trailing edges of the wing. A cambered airfoil lifts at zero angle, so it needs less. On a tandem, the lift from the incidence of the front wing is taken off first.",
    formula: "Lift coefficient ÷ lift slope + zero-lift angle of the airfoil",
    cite: METHOD,
  },
  bending: {
    label: "Bending at the wing root",
    body: "Bending of one half of the wing in level flight, from lift alone. Multiply by the load factor for a manoeuvre. The mass of the wing and booms would lower it.",
    formula: "Σ(lift on each strip × its distance from the centreline)",
    cite: METHOD,
  },
  stall: {
    label: "Stalls first",
    body: "The wing with the higher section lift coefficient stalls first. Both are given at the maximum lift coefficient, with the balance point at its furthest aft. The front wing should go first, so that the nose drops and the aircraft recovers. The elevator and the difference in Reynolds number between the wings are left out. If the rear wing goes first, move the balance point forward or make the rear wing larger.",
    formula:
      "front lift = (weight × (rear quarter chord − balance point) − section moments) ÷ wing spacing",
    cite: "Gundlach, Designing Unmanned Aircraft Systems, §4.4.3",
  },
};

/** What the lattice says about the settled dimensions. */
export function CruiseLift({
  cruise: { lattice, load, margin, angleDeg, stall },
}: {
  cruise: ReturnType<typeof useCruiseLift>;
}) {
  if (!lattice) return null;
  const rows: [keyof typeof ROWS, string | null][] = [
    ["neutral", `${toText(lattice.neutralX * 1000, 0)} mm`],
    ["margin", margin === null ? null : `${toText(margin * 100, 1)}%`],
    ["efficiency", toText((load ?? lattice).spanEfficiency, 3)],
    ["angle", angleDeg === null ? null : `${toText(angleDeg, 1)}°`],
    ["bending", load && `${toText(load.rootBendingNm, 1)} N·m`],
    ...(stall
      ? [
          [
            "stall",
            stall.frontFirst
              ? `Front ${toText(stall.front, 2)}, rear ${toText(stall.rear, 2)}`
              : `Rear ${toText(stall.rear, 2)}, front ${toText(stall.front, 2)}`,
          ] as [keyof typeof ROWS, string],
        ]
      : []),
  ];
  return (
    <PanelSection title="Lift and stability">
      <dl className="m-0 flex flex-col gap-1.5">
        {rows.map(([id, value]) => (
          <div key={id} className="flex items-baseline justify-between gap-3">
            <dt className="flex items-center gap-2">
              {ROWS[id].label}
              <Hint inputId={`lift-${id}`} spec={ROWS[id]} />
            </dt>
            <dd
              className={`m-0 text-right font-medium ${
                id === "stall" && !stall?.frontFirst
                  ? "text-accent-dark"
                  : "text-ink"
              }`}
            >
              {value ?? "Not known"}
            </dd>
          </div>
        ))}
      </dl>
      {margin === null ? (
        <p className="m-0 mt-2 text-small text-ink-muted">
          The static margin needs the masses and a confirmed equipment layout.
        </p>
      ) : null}
      {load ? null : (
        <p className="m-0 mt-2 text-small text-ink-muted">
          The angle and bending need the takeoff mass and cruise speed.
        </p>
      )}
      {load && angleDeg === null ? (
        <p className="m-0 mt-2 text-small text-ink-muted">
          The angle needs a confirmed airfoil.
        </p>
      ) : null}
    </PanelSection>
  );
}
