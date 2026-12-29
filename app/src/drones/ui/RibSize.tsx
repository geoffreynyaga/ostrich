import type { HintSpec } from "../../components/sheet/Hint";
import { controlSurfaces } from "../model/controlSurfaces";
import type { Geometry } from "../model/designFields";
import type { Part } from "../model/equipment";
import { toText } from "../model/fields";
import {
  readRibs,
  RIB_GAP_BODY,
  RIB_GAP_TIP,
  RIB_MATERIAL,
  RIB_MATERIALS,
  RIB_THICKNESS,
  ribSets,
  ribsKg,
} from "../model/ribs";
import { sidesOf } from "../model/mesh";
import { isWing } from "../model/section";
import { useStudy } from "../state/StudyProvider";
import { ChoiceRows } from "./ChoiceRows";
import { EntryRow } from "./EntryRow";
import { massLabel } from "./PartsList";
import { PanelSection } from "./StepFrame";

const HINT: HintSpec = {
  label: "Ribs",
  body: "Each motor arm on the wing is held between two ribs, one tight against each side. One rib stands at the body, one at the tip, one at each end of the aileron, and one at each break in the wing. More ribs fill the gaps between them. A rib that would cut through a servo moves to its side. The tailplane and fin have a rib at the root, the tip and each end of the elevator and rudder, with gaps from the rib count formula. N is the ribs from root to tip of one half, and a fin counts as one half of a surface with twice its height. A foam wing uses fewer ribs than the formula. Each rib is taken as a solid plate of the full section, with a hole in the wing for the spar. A rib that meets a control surface stops at its hinge, so it is lighter than shown. Their strength is not checked. The mass is already part of the airframe share.",
  formula:
    "N = INT(span ÷ mean chord) + 1, gap = half span ÷ (N − 1), mass = Σ (section area − spar hole) × thickness × density",
  cite: [
    RIB_GAP_BODY.cite,
    "Ribs at control surface ends: Keane, section 14.1",
    ...RIB_MATERIALS.map(({ label, cite }) => `${label}: ${cite}`),
  ].join(". "),
};

interface Props {
  geometry: Geometry;
  parts: Part[];
}

function Results({ geometry, parts }: Props) {
  const { draft } = useStudy().study;
  const { wing, thickness } = geometry;
  const reading = readRibs(draft);
  if (reading.status === "none") return null;
  if (reading.status === "invalid")
    return <p className="m-0 text-small text-accent-dark">{reading.message}</p>;
  if (reading.status !== "ok" || !wing || !thickness)
    return (
      <p className="m-0 text-small text-ink-muted">
        Needs a confirmed rib material, gaps and thickness, and the wing.
      </p>
    );
  const { ribs } = reading;
  const [main, ...others] = ribSets(
    draft,
    geometry,
    parts,
    ribs,
    controlSurfaces(draft, geometry, parts)
  );
  if (main.plan.status === "invalid")
    return (
      <p className="m-0 text-small text-accent-dark">{main.plan.message}</p>
    );
  const { places } = main.plan;
  const tail = others.flatMap(({ on, plan }) =>
    plan.status === "ok" ? [{ on, places: plan.places }] : []
  );
  const massKg = [{ on: main.on, places }, ...tail].reduce(
    (sum, set) => sum + ribsKg(draft, set.on, thickness, set.places, ribs),
    0
  );
  const gaps = places.slice(1).map((y, i) => (y - places[i]) * 1000);
  return (
    <>
      <dl className="m-0 flex flex-col gap-1.5 [&>div]:flex [&>div]:justify-between [&_dd]:m-0 [&_dd]:font-medium [&_dd]:text-ink">
        <div>
          <dt>
            Ribs in the {others.some(({ on }) => isWing(on)) ? "rear" : "whole"}{" "}
            wing
          </dt>
          <dd>{2 * places.length}</dd>
        </div>
        <div>
          <dt>Gap beside the body</dt>
          <dd>{toText(gaps[0], 0)} mm</dd>
        </div>
        <div>
          <dt>Gap beside the tip</dt>
          <dd>{toText(gaps[gaps.length - 1], 0)} mm</dd>
        </div>
        {tail.map(({ on, places: at }) => (
          <div key={on.id}>
            <dt>Ribs in the {on.label.toLowerCase()}</dt>
            <dd>{sidesOf(on).length * at.length}</dd>
          </div>
        ))}
        <div>
          <dt>Mass of the ribs</dt>
          <dd>{massLabel(massKg)}</dd>
        </div>
      </dl>
    </>
  );
}

/** The plates across the wing: how close, of what, and how thick. */
export function RibSize(props: Props) {
  const { draft } = useStudy().study;
  return (
    <PanelSection title="Ribs" hint={HINT}>
      <Results {...props} />
      <div className="-mx-[18px] mt-2">
        {readRibs(draft).status === "none" ? null : (
          <>
            <EntryRow field={RIB_GAP_BODY} />
            <EntryRow field={RIB_GAP_TIP} />
            <EntryRow field={RIB_THICKNESS} />
          </>
        )}
        <ChoiceRows field={RIB_MATERIAL} />
      </div>
    </PanelSection>
  );
}
