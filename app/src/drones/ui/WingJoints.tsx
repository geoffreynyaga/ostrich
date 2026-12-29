import type { ReactNode } from "react";

import type { HintSpec } from "../../components/sheet/Hint";
import { selectedAirfoil } from "../model/airfoil";
import { eachWing, hasBody, type Geometry } from "../model/designFields";
import type { Part } from "../model/equipment";
import { readChoice, readNumber, toText } from "../model/fields";
import { partsOn } from "../model/hover";
import { hasLiftRotors } from "../model/liftSystem";
import { waitingWing } from "../model/requirements";
import { LOAD_FACTOR, readSpar } from "../model/spar";
import type { Tube } from "../model/tube";
import type { CruiseLoad, Lattice } from "../model/vortexLattice";
import { changeWing } from "../model/wingChange";
import { BOOM_MOUNT, WING_HOLD, WING_PARTS } from "../model/wingFields";
import { wingLoads, type PlaceLoad, type SparCheck } from "../model/wingLoads";
import { useStudy } from "../state/StudyProvider";
import { ChoiceRows } from "./ChoiceRows";
import type { useCruiseLift } from "./CruiseLift";
import { PanelSection } from "./StepFrame";
import { StrengthUsed } from "./StrengthUsed";

const HINT: HintSpec = {
  label: "Wing joints",
  body: "Shear, bending and torque summed over the strips of lift outboard of each joint in the first cruise leg, multiplied by the design load factor. Lift acts at a quarter of each chord and the section adds its pitching moment at cruise dynamic pressure. Body frames, torque pegs, rear tubes, joint pieces and boom saddles are drawn at nominal sizes and their strength is not calculated.",
  formula:
    "V = Σ F, M = Σ F × Δy × stretch, T = Σ (F × (x_spar − x_lift) × a_y + q × Cm × c² × Δy)",
  cite: "Carry-through options: Raymer, Aircraft Design: A Conceptual Approach, 6th ed., section 8.3.2, Fig. 8.13, pp. 228–229; Keane et al., Small Unmanned Fixed-wing Aircraft Design, section 3.5. Strip loads: Raymer, 6th ed., p. 503; Gundlach, Designing Unmanned Aircraft Systems, section 7.6.2. Boom joint: Keane et al., sections 14.1 and 17.4.1",
};

function LoadRows({
  load,
  rear,
}: {
  load: PlaceLoad;
  rear?: [string, number];
}) {
  return (
    <dl className="m-0 mt-1.5 flex flex-col gap-1 [&>div]:flex [&>div]:justify-between [&_dd]:m-0 [&_dd]:font-medium [&_dd]:text-ink">
      <div>
        <dt>Bending moment</dt>
        <dd>{toText(load.momentNm, 1)} N·m</dd>
      </div>
      <div>
        <dt>Shear</dt>
        <dd>{toText(load.shearN, 1)} N</dd>
      </div>
      <div>
        <dt>Torque about spar</dt>
        <dd>{toText(load.torqueNm, 2)} N·m</dd>
      </div>
      {rear ? (
        <div>
          <dt>{rear[0]}</dt>
          <dd>{toText(rear[1], 1)} N</dd>
        </div>
      ) : null}
    </dl>
  );
}

function JointSide({ label, side }: { label: string; side: SparCheck }) {
  if (side.strength)
    return (
      <div className="mt-2">
        <StrengthUsed
          label={label}
          share={side.strength.share}
          detail={`${toText(side.strength.stressMpa, 1)} MPa, ${toText(side.momentNm, 1)} N·m, ${toText(side.shearN, 1)} N shear`}
        />
      </div>
    );
  return (
    <dl className="m-0 mt-1.5 flex flex-col gap-1 [&>div]:flex [&>div]:justify-between [&_dd]:m-0 [&_dd]:font-medium [&_dd]:text-ink">
      <div>
        <dt>{label}</dt>
        <dd>
          {toText(side.momentNm, 1)} N·m, {toText(side.shearN, 1)} N
        </dd>
      </div>
    </dl>
  );
}

/** The loads that the joints of one wing pass on. */
function OneWing({
  geometry,
  parts,
  lattice,
  load,
  loadFactor,
  sectionMoment,
  tube,
  mount,
  gText,
}: {
  geometry: Geometry;
  parts: Part[];
  lattice: Lattice;
  load: CruiseLoad;
  loadFactor: number;
  sectionMoment: number;
  tube: Tube | null;
  mount: string | null;
  gText: string;
}) {
  const { wing, body } = geometry;
  const loads = wingLoads(
    geometry,
    partsOn(wing!, parts),
    lattice,
    load,
    loadFactor,
    sectionMoment,
    tube
  );
  const hold = wing!.hold?.by;
  const rearLabel =
    hold === "tubes" ? "Rear tube force" : "Rear torque peg force";

  const holdNotes: Record<string, string> = {
    frames:
      "Two body frames and a rear torque peg are drawn at nominal sizes. Frame strength is not calculated.",
    tube: "The spar tube crosses the body, with a rear torque peg drawn at a nominal size.",
    tubes:
      "Two tubes cross the body. The rear tube is drawn at a nominal size and is not strength checked.",
  };
  const holdNote = hold ? holdNotes[hold] : null;

  let jointSection: ReactNode = null;
  if (loads.joint) {
    jointSection = (
      <div
        className={
          body && loads.body ? "border-t border-studio-fill pt-2.5" : ""
        }
      >
        <p className="m-0 text-small font-medium text-ink">
          At the boom joint ({gText})
        </p>
        <JointSide label="Inner side of joint" side={loads.joint.inner} />
        <JointSide label="Outer side of joint" side={loads.joint.outer} />
        <p className="m-0 mt-1.5 text-small text-ink-muted">
          {mount === "under"
            ? "The joint piece and boom saddle are drawn at a nominal size. Their strength is not calculated."
            : "The joint piece is drawn at a nominal size. Its strength is not calculated."}
        </p>
      </div>
    );
  } else if (mount === "under") {
    jointSection = (
      <p className="m-0 text-small text-ink-muted">
        The boom saddle is drawn at a nominal size. Its strength is not
        calculated.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {wing!.label === "Wing" ? null : (
        <p className="m-0 font-medium text-ink">{wing!.label}</p>
      )}
      {body && loads.body ? (
        <div>
          <p className="m-0 text-small font-medium text-ink">
            At the body skin ({gText})
          </p>
          <LoadRows
            load={loads.body}
            rear={loads.rearN !== null ? [rearLabel, loads.rearN] : undefined}
          />
          {holdNote ? (
            <p className="m-0 mt-1.5 text-small text-ink-muted">{holdNote}</p>
          ) : null}
        </div>
      ) : null}
      {jointSection}
    </div>
  );
}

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
  const { wing, thickness } = geometry;
  const hasBooms = hasLiftRotors(draft);
  if (!hasBody(draft) && !hasBooms)
    return (
      <p className="m-0 text-small text-ink-muted">
        This layout has no body and no lift booms, so the wing runs straight
        through in one continuous part.
      </p>
    );

  const spar = readSpar(draft);
  const factor = readNumber(draft, LOAD_FACTOR);
  let loadFactor: number | null = null;
  if (factor.status === "ok") loadFactor = factor.value;
  else if (spar.status === "none") loadFactor = 1;
  if (
    !wing ||
    !thickness ||
    waitingWing(draft).length > 0 ||
    loadFactor === null ||
    !lattice ||
    !load
  )
    return (
      <p className="m-0 text-small text-ink-muted">
        Needs confirmed wing joint choices, the wing, takeoff mass, cruise speed
        {spar.status === "none" ? "." : ", and the design load factor on Spar."}
      </p>
    );

  const sectionMoment =
    selectedAirfoil(draft).section?.theory.momentCoefficientQuarterChord ?? 0;
  const tube = spar.status === "ok" ? spar.tube : null;
  return (
    <div className="flex flex-col gap-4">
      {eachWing(geometry).map((view) => (
        <OneWing
          key={view.wing!.id}
          geometry={view}
          parts={parts}
          lattice={lattice}
          load={load}
          loadFactor={loadFactor}
          sectionMoment={sectionMoment}
          tube={tube}
          mount={readChoice(draft, BOOM_MOUNT)}
          gText={
            factor.status === "ok"
              ? `${toText(loadFactor, 1)} g`
              : "1 g level flight"
          }
        />
      ))}
    </div>
  );
}

/** How the wings meet the body and the lift booms, and the loads those joints carry. */
export function WingJoints(props: Parameters<typeof Results>[0]) {
  const { study, starts } = useStudy();
  const { draft } = study;
  const lifted = hasLiftRotors(draft);
  const editWing = (id: string) => (current: typeof draft, chosen: string) =>
    changeWing(current, starts.preview, { [id]: chosen });

  return (
    <PanelSection title="Wing joints" hint={HINT}>
      <Results {...props} />
      <div className="-mx-[18px] mt-2">
        {hasBody(draft) ? <ChoiceRows field={WING_HOLD} /> : null}
        <ChoiceRows
          field={WING_PARTS}
          value={lifted ? undefined : "one"}
          write={editWing(WING_PARTS.id)}
        />
        {lifted ? (
          <ChoiceRows field={BOOM_MOUNT} write={editWing(BOOM_MOUNT.id)} />
        ) : null}
      </div>
    </PanelSection>
  );
}
