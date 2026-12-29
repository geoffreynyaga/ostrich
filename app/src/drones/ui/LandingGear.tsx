import { useAtomValue } from "jotai";

import type { HintSpec } from "../../components/sheet/Hint";
import { SAFETY_FACTOR } from "../model/boom";
import type { Geometry } from "../model/designFields";
import type { Part } from "../model/equipment";
import {
  isLocked,
  readChoice,
  readNumber,
  toText,
  writeChoices,
} from "../model/fields";
import {
  GEAR,
  gearEvidence,
  gearFields,
  LEG_THICKNESS,
  readGear,
  standsOf,
  type GearReading,
} from "../model/landingGear";
import type { Point } from "../model/mesh";
import { MM_PER_M } from "../model/tube";
import { assemblyAtom } from "../state/studySession";
import { useStudy } from "../state/StudyProvider";
import { ChoiceRows } from "./ChoiceRows";
import { Button } from "./controls";
import { EntryRow } from "./EntryRow";
import { listOf } from "./Estimate";
import { massLabel } from "./PartsList";
import { PanelSection } from "./StepFrame";
import { StrengthUsed } from "./StrengthUsed";

const HINT: HintSpec = {
  label: "Landing gear",
  body: "The feet reach below the lowest point of the aircraft by the clearance you enter, with the legs fully bent. Each leg is a flat spring held at its bend. It stops its share of the heaviest load at the touchdown speed while the rotors carry the weight. Strength allows for 1.5 times that stress. Before it tips over, an aircraft can usually lean at least 27° sideways and 15° fore and aft, a rule from crewed aircraft that taxi. Legs may bend by a third of their length, where the formula is a tenth out. Not included: one leg landing first, sliding, fatigue, the bolts and the body around them. Studs are 20 mm nylon rods and their strength is not calculated. The mass comes out of the subsystems share.",
  formula:
    "height = reach below the belly + clearance + bend. bend = F × sin²θ × l³ ÷ (3 × E × I), I = w × t³ ÷ 12, F = speed × √(mass × F ÷ bend)",
  cite: "Raymer, Aircraft Design, 6th ed., Eqs. 11.8 and 11.14 to 11.19, pages 342 and 343. Safety factor: pages 494 and 511. Bend: Bisshopp and Drucker, Large Deflection of Cantilever Beams, 1945",
};

const mm = (metres: number) => `${toText(metres * MM_PER_M, 1)} mm`;

const ROWS =
  "m-0 flex flex-col gap-1.5 [&>div]:flex [&>div]:justify-between [&>div]:gap-3 [&_dd]:m-0 [&_dd]:text-right [&_dd]:font-medium [&_dd]:text-ink";

interface Props {
  geometry: Geometry;
  /** At launch, then at landing. */
  loads: Part[][];
  /** The balance point of each load, once the layout is confirmed. */
  cgs: (Point | null)[];
}

function Results({
  reading,
  loads: [parts],
  cgs,
}: Pick<Props, "loads" | "cgs"> & { reading: GearReading }) {
  const { draft } = useStudy().study;
  if (reading.status === "none")
    return (
      <p className="m-0 text-small text-ink-muted">Choose studs or legs.</p>
    );
  if (reading.status === "open")
    return (
      <p className="m-0 text-small text-ink-muted">
        Needs {listOf(reading.needs)}.
      </p>
    );
  if (reading.status === "failed")
    return <p className="m-0 text-small text-accent-dark">{reading.message}</p>;
  const { plan } = reading;
  const pairs = parts.flatMap(({ gear }) => gear ?? []);
  const loadsOn = pairs.flatMap(({ load }) => load ?? []);
  const hardest = loadsOn.length
    ? loadsOn.reduce((most, load) => (load.used > most.used ? load : most))
    : null;
  const stands = standsOf(parts, cgs);
  const problems = gearEvidence(draft, parts, reading, cgs).filter(
    ({ finding }) => finding === "not-met" || finding === "warning"
  );
  return (
    <>
      {hardest ? (
        <StrengthUsed
          label={`Strength used at ${SAFETY_FACTOR} × landing load`}
          share={hardest.used}
          detail={`${toText(SAFETY_FACTOR * hardest.stressMpa, 0)} MPa at ${toText(hardest.loadG, 1)} g`}
        />
      ) : null}
      <dl className={`${ROWS} ${hardest ? "mt-3" : ""}`}>
        <div>
          <dt>Height</dt>
          <dd>{mm(Math.max(...pairs.map(({ heightM }) => heightM)))}</dd>
        </div>
        <div>
          <dt>Lowest point</dt>
          <dd>{plan.lowest.name}</dd>
        </div>
        {plan.propellerZ === null ? null : (
          <div>
            <dt>Propeller below belly</dt>
            <dd>{mm(Math.max(0, plan.bellyZ - plan.propellerZ))}</dd>
          </div>
        )}
        {hardest ? (
          <>
            <div>
              <dt>Legs bend</dt>
              <dd>{mm(plan.strokeM)}</dd>
            </div>
            <div>
              <dt>Width between feet</dt>
              <dd>{mm(2 * Math.min(...pairs.map(({ footM }) => footM)))}</dd>
            </div>
          </>
        ) : null}
        {stands ? (
          <>
            <div>
              <dt>Leans sideways</dt>
              <dd>{toText(stands.sideDeg, 0)}°</dd>
            </div>
            <div>
              <dt>Leans fore and aft</dt>
              <dd>
                {toText(Math.min(stands.forwardDeg, stands.aftDeg), 0)}°
              </dd>
            </div>
          </>
        ) : null}
        <div>
          <dt>Mass</dt>
          <dd>{massLabel(plan.kg)}</dd>
        </div>
      </dl>
      {problems.map(({ id, finding, detail }) => (
        <p
          key={id}
          className={`m-0 mt-2 text-small ${finding === "not-met" ? "text-accent-dark" : "text-attention-line"}`}
        >
          {detail}.
        </p>
      ))}
    </>
  );
}

/** The thinnest plate that holds, once everything else is settled. */
function Thinnest({ reading }: { reading: GearReading }) {
  const { study, update } = useStudy();
  const { draft } = study;
  let found: number | null | undefined;
  if (reading.status === "ok") found = reading.plan.thinnestMm;
  else if (reading.status !== "none") found = reading.thinnestMm;
  const entered = readNumber(draft, LEG_THICKNESS);
  if (found === undefined) return null;
  if (found === null)
    return (
      <p className="m-0 px-5 pb-2.5 text-small text-accent-dark">
        No plate up to half as thick as it is wide holds. Try a wider
        plate, a slower touchdown or carbon.
      </p>
    );
  if (entered.status === "ok" && entered.value === found) return null;
  return (
    <div className="flex items-center justify-between gap-3 px-5 pb-2.5 text-small text-ink-muted">
      <span>{found} mm is the thinnest that holds.</span>
      <Button
        className="flex-none !px-3"
        disabled={isLocked(draft, LEG_THICKNESS.id)}
        onClick={() =>
          update((current) => ({
            ...current,
            draft: writeChoices(current.draft, {
              [LEG_THICKNESS.id]: String(found),
            }),
          }))
        }
      >
        Use {found} mm
      </Button>
    </div>
  );
}

/** What the aircraft stands on, how tall it is and whether it holds. */
export function LandingGear({ geometry, loads, cgs }: Props) {
  const { draft } = useStudy().study;
  const result = useAtomValue(assemblyAtom);
  const reading = readGear(
    draft,
    geometry,
    loads[0],
    result.status === "ok" ? result : null
  );
  return (
    <>
      <PanelSection title="Landing gear" hint={HINT}>
        <Results reading={reading} loads={loads} cgs={cgs} />
      </PanelSection>
      <PanelSection>
        <div className="-mx-5">
          <ChoiceRows field={GEAR} />
          {readChoice(draft, GEAR)
            ? gearFields(draft)
                .slice(1)
                .map((field) =>
                  field.kind === "choice" ? (
                    <ChoiceRows key={field.id} field={field} />
                  ) : (
                    <EntryRow key={field.id} field={field} />
                  )
                )
            : null}
          <Thinnest reading={reading} />
        </div>
      </PanelSection>
    </>
  );
}
