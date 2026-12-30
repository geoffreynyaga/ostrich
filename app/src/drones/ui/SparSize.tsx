import type { HintSpec } from "../../components/sheet/Hint";
import { boomPairs } from "../model/boom";
import { eachWing, type Geometry } from "../model/designFields";
import { evaluate } from "../model/evaluate";
import type { Part } from "../model/equipment";
import { readChoice, readNumber, toText } from "../model/fields";
import { bendsOf } from "../model/geometry";
import { hasLiftRotors, RECOMMENDED_HOVER_THRUST_RATIO } from "../model/liftSystem";
import { STRUCTURE_MASS_MODE } from "../model/sizingFields";
import {
  LOAD_FACTOR,
  readSpar,
  SPAR_MATERIAL,
  SPAR_OUTER,
  SPAR_PLY_0,
  SPAR_PLY_45,
  SPAR_SECTION,
  SPAR_WALL,
  SPAR_WIDTH,
  sparMassPerLengthKgM,
  sparRoom,
  sparSectionOf,
  sparStructuralCheck,
  vtolSparLoad,
} from "../model/spar";
import { builtUpStructureMass } from "../model/structureMass";
import { waitingWing } from "../model/requirements";
import { sparTubes } from "../model/wingBuild";
import { useStudy } from "../state/StudyProvider";
import { ChoiceRows } from "./ChoiceRows";
import type { useCruiseLift } from "./CruiseLift";
import { EntryRow } from "./EntryRow";
import { massLabel } from "./PartsList";
import { PanelSection } from "./StepFrame";
import { StrengthUsed } from "./StrengthUsed";

const HINT: HintSpec = {
  label: "Wing spar",
  body: "Evaluates the wing spar under aerodynamic bending, vertical shear, and pitching torque at the design load factor, checking axial strength, shear/torsion strength, and thin-walled tube crippling or box/I-beam plate buckling. For VTOL quadplanes, also checks root bending under vertical takeoff hover thrust on the wing booms.",
  cite: "Keane et al., §14.2; Raymer Eq. 14.33; NASA SP-8007; Stroud & Agranoff, NASA TN D-8257",
};

const pct = (value: number) => `${Math.round(value * 100)}%`;

function Results({
  geometry,
  parts,
  cruise: { lattice, load },
}: {
  geometry: Geometry;
  parts: Part[];
  cruise: ReturnType<typeof useCruiseLift>;
}) {
  const { draft } = useStudy().study;
  const { wing, thickness, body } = geometry;
  const spar = readSpar(draft);
  const factor = readNumber(draft, LOAD_FACTOR);
  if (spar.status === "none") return null;
  if (spar.status === "invalid")
    return <p className="m-0 text-small text-accent-dark">{spar.message}</p>;
  if (
    spar.status === "open" ||
    factor.status !== "ok" ||
    !wing ||
    !thickness ||
    waitingWing(draft).length > 0 ||
    !lattice ||
    !load
  )
    return (
      <p className="m-0 text-small text-ink-muted">
        Needs a confirmed spar size, material and load factor, the wing and its
        joints, the takeoff mass and the cruise speed.
      </p>
    );
  const { tube } = spar;
  // Both wings of a tandem have the same spar, so the harder case is shown.
  const wings = eachWing(geometry).map((view) => view.wing!);
  const checked = wings
    .map((on) =>
      sparStructuralCheck(
        draft,
        tube,
        on,
        lattice.strips,
        load.newtonsPerMetre,
        load.pressurePa,
        factor.value
      )
    )
    .reduce((most, next) =>
      next.maxFailureIndex > most.maxFailureIndex ? next : most
    );
  const room = wings
    .map((on) => sparRoom(on, thickness))
    .reduce((least, next) => (next.depthMm < least.depthMm ? next : least));
  const bends = bendsOf(wing.stations);
  const tight = room.depthMm < tube.outerMm;
  const kgPerM = sparMassPerLengthKgM(draft, tube);
  const kg = eachWing(geometry)
    .flatMap((view) => sparTubes(view, parts, tube.outerMm))
    .reduce(
      (sum, { from, to }) =>
        sum + kgPerM * Math.hypot(...from.map((n, i) => to[i] - n)),
      0
    );
  const ev = evaluate(draft);
  const liftPairs = boomPairs(parts, geometry.booms);
  const boomOffsetM =
    geometry.booms?.y ??
    (liftPairs.length > 0 ? Math.abs(liftPairs[0][0].point[1]) : null);
  const vtolLoad =
    hasLiftRotors(draft) && ev.status === "ok"
      ? vtolSparLoad(
          draft,
          tube,
          wing,
          boomOffsetM,
          ev.takeoffKg,
          RECOMMENDED_HOVER_THRUST_RATIO
        )
      : null;
  const builtUp = builtUpStructureMass(draft);
  const heldAt =
    body && wing.hold?.by === "frames" ? "at the body" : "at the centreline";
  return (
    <>
      <StrengthUsed
        label={`Peak utilization at ${toText(factor.value, 1)} g (${checked.governingMode})`}
        share={checked.maxFailureIndex}
        detail={`${toText(checked.stressMpa, 1)} MPa, ${toText(checked.momentNm, 1)} N·m, ${toText(Math.abs(checked.torqueNm), 1)} N·m torque ${heldAt}`}
      />
      <dl className="m-0 mt-3 flex flex-col gap-1.5 [&>div]:flex [&>div]:justify-between [&_dd]:m-0 [&_dd]:font-medium [&_dd]:text-ink">
        <div>
          <dt>Bending / shear / buckling</dt>
          <dd
            className={
              checked.maxFailureIndex > 1 ? "!text-accent-dark" : undefined
            }
          >
            {pct(checked.axialStrengthIndex)} / {pct(checked.shearStrengthIndex)}{" "}
            / {pct(checked.bucklingIndex)}
          </dd>
        </div>
        {vtolLoad ? (
          <div>
            <dt>VTOL takeoff boom load</dt>
            <dd
              className={
                vtolLoad.maxFailureIndex > 1 ? "!text-accent-dark" : undefined
              }
            >
              {pct(vtolLoad.maxFailureIndex)} ({toText(vtolLoad.momentNm, 1)} N·m)
            </dd>
          </div>
        ) : null}
        <div>
          <dt>Wing tip bends up</dt>
          <dd>{toText(checked.tipMm, 0)} mm</dd>
        </div>
        <div>
          <dt>Largest spar that fits</dt>
          <dd className={tight ? "!text-accent-dark" : undefined}>
            {toText(room.depthMm, 1)} mm
          </dd>
        </div>
        <div>
          <dt>Mass of the spar</dt>
          <dd>{massLabel(kg)}</dd>
        </div>
        {builtUp ? (
          <div>
            <dt>Built-up airframe mass</dt>
            <dd>
              {massLabel(builtUp.totalKg)} (skin {massLabel(builtUp.skinKg)})
            </dd>
          </div>
        ) : null}
      </dl>
      {checked.sectionKind === "ibeam" ? (
        <p className="m-0 mt-2 text-small text-ink-muted">
          An open I-beam carries bending and shear; wing torsion is assumed to
          be carried by the closed D-box skin.
        </p>
      ) : null}
      {bends.length > 0 ? (
        <p className="m-0 mt-2 text-small text-ink-muted">
          The spar bends {toText(bends[0].y * 1000, 0)} mm from the centreline,
          where the dihedral changes. The angled joiner there is not checked.
        </p>
      ) : null}
      {tight ? (
        <p className="m-0 mt-2 text-small text-accent-dark">
          The spar is too wide for the wing {toText(room.y * 1000, 0)} mm from
          the centreline.
        </p>
      ) : null}
    </>
  );
}

/** The size of the spar inside the wing, and whether it is strong enough. */
export function SparSize(props: Parameters<typeof Results>[0]) {
  const { draft } = useStudy().study;
  const hasSpar = readSpar(draft).status !== "none";
  const section = sparSectionOf(draft);
  const isComposite = readChoice(draft, SPAR_MATERIAL) === "composite";
  return (
    <PanelSection title="Wing spar" hint={HINT}>
      <Results {...props} />
      <div className="-mx-[18px] mt-2">
        {hasSpar ? (
          <>
            <ChoiceRows field={SPAR_SECTION} />
            <EntryRow field={SPAR_OUTER} />
            <EntryRow field={SPAR_WALL} />
            {section !== "tube" ? <EntryRow field={SPAR_WIDTH} /> : null}
            {isComposite ? (
              <>
                <EntryRow field={SPAR_PLY_0} />
                <EntryRow field={SPAR_PLY_45} />
              </>
            ) : null}
            <EntryRow field={LOAD_FACTOR} />
          </>
        ) : null}
        <ChoiceRows field={SPAR_MATERIAL} />
        <ChoiceRows field={STRUCTURE_MASS_MODE} />
      </div>
    </PanelSection>
  );
}
