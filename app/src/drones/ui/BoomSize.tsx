import { Fragment } from "react";

import type { HintSpec } from "../../components/sheet/Hint";
import {
  BOOM_MATERIAL,
  BOOM_OUTER,
  BOOM_WALL,
  boomChecks,
  boomEntries,
  boomNeeds,
  boomsKg,
  readBoom,
  SAFETY_FACTOR,
  suggestBooms,
  wingDepthMm,
  type BoomOption,
} from "../model/boom";
import { frontWingOf, type Geometry } from "../model/designFields";
import type { Part } from "../model/equipment";
import { isLocked, readChoice, toText, writeChoices } from "../model/fields";
import { rotorArms } from "../model/hover";
import { hasLiftRotors } from "../model/liftSystem";
import { sizeLabel } from "../model/tubeCatalogue";
import { BOOM_MOUNT } from "../model/wingFields";
import { useStudy } from "../state/StudyProvider";
import { ChoiceRows } from "./ChoiceRows";
import { Button } from "./controls";
import { EntryRow } from "./EntryRow";
import { listOf } from "./Estimate";
import { massLabel } from "./PartsList";
import { PanelSection } from "./StepFrame";
import { StrengthUsed } from "./StrengthUsed";

const HINT: HintSpec = {
  label: "Lift motor booms",
  body: "One tube on each side carries a front and a rear motor. The load is one motor at full bench thrust, with the tube held at the edge of the wing. Each limit is judged on the motor that uses most of it. Strength allows for 1.5 times that load. The motor may move by 1/150 of its arm, a tube maker's guide for drone arms and not a regulation. Hover needs less thrust than this, so it never sets the size. Not included: landing, vibration, fatigue, gusts, twisting, motor torque, crushing of the wall, the clamps and the motor mounts, whose size is not known here. The mass is already part of the airframe share.",
  formula:
    "stress = M × d ÷ (2 × I), droop = F × arm³ ÷ (3 × E × I), I = π × (d⁴ − inside⁴) ÷ 64",
  cite: "Keane et al., Small Unmanned Fixed-wing Aircraft Design, section 14.2. Safety factor: Raymer, Aircraft Design, 6th ed., pages 494 and 511. Movement: HyperX Carbon, Carbon Fiber Tube Strength, Load Capacity & Engineering Guide 2026",
};

const TAIL_HINT: HintSpec = {
  label: "Tail booms",
  body: "One tube on each side runs from the wing to the tail. Bending and twisting from the tail are not calculated, so a tube shown here is not proven strong enough. The mass is already part of the airframe share.",
  cite: "Tube size on a real aircraft: Keane et al., Small Unmanned Fixed-wing Aircraft Design, Table 15.1",
};

const SUGGESTION_HINT: HintSpec = {
  label: "Suggested boom",
  body: "The lightest tube on sale that passes both limits, then a stiffer one and the lightest from each other supplier. The mass is for both booms. Every carbon tube is taken as woven carbon, so one with more fibre along its length bends less than shown. Sizes were read from the suppliers' pages in December 2026. Check stock and price with them.",
};

interface Props {
  parts: Part[];
  geometry: Geometry;
}

function MotorLoads({ check }: { check: ReturnType<typeof boomChecks> }) {
  return (
    <>
      <StrengthUsed
        label={`Strength used at ${SAFETY_FACTOR} × full thrust`}
        share={check.used.strength}
        detail={`${toText(SAFETY_FACTOR * check.stressMpa, 1)} MPa, ${toText(SAFETY_FACTOR * check.momentNm, 1)} N·m on a ${toText(check.armM * 1000, 0)} mm arm`}
      />
      <div className="mb-3 mt-3">
        <StrengthUsed
          label="Movement used at full thrust"
          share={check.used.movement}
          detail={`Motor moves ${toText(check.movesMm, 2)} of ${toText(check.allowedMm, 2)} mm and tilts ${toText(check.tiltsDeg, 2)}°`}
        />
      </div>
    </>
  );
}

function Results({ parts, geometry }: Props) {
  const { wing, thickness, booms } = geometry;
  const front = frontWingOf(geometry);
  const { draft } = useStudy().study;
  const lifted = hasLiftRotors(draft);
  const boom = readBoom(draft);
  if (boom.status === "invalid")
    return <p className="m-0 text-small text-accent-dark">{boom.message}</p>;
  const needs = [
    ...(lifted ? boomNeeds(parts, wing, thickness, front) : []),
    ...(boom.status === "open" ? ["a confirmed boom size and material"] : []),
  ];
  if (needs.length || boom.status === "open" || !wing || !thickness)
    return (
      <p className="m-0 text-small text-ink-muted">Needs {listOf(needs)}.</p>
    );
  const check = lifted
    ? boomChecks(boom.tube, rotorArms(parts, wing, front), parts, booms)
    : null;
  const depthMm = wingDepthMm(parts, wing, thickness, front, booms);
  return (
    <>
      {check ? <MotorLoads check={check} /> : null}
      <dl className="m-0 flex flex-col gap-1.5 [&>div]:flex [&>div]:justify-between [&_dd]:m-0 [&_dd]:font-medium [&_dd]:text-ink">
        <div>
          <dt>Mass of both booms</dt>
          <dd>{massLabel(boomsKg(boom.tube, parts, booms))}</dd>
        </div>
      </dl>
      {booms ? (
        <p className="m-0 mt-2 text-small text-ink-muted">
          Loads from the tail are not checked.
        </p>
      ) : null}
      {readChoice(draft, BOOM_MOUNT) !== "under" &&
      boom.tube.outerMm > depthMm ? (
        <p className="m-0 mt-2 text-small text-accent-dark">
          The boom is thicker than the wing it passes through, which is{" "}
          {toText(depthMm, 1)} mm deep there.
        </p>
      ) : null}
    </>
  );
}

function Option({
  option: { tube, check, shops },
  suggested,
  depthMm,
}: {
  option: BoomOption;
  suggested: boolean;
  depthMm: number;
}) {
  const { study, update } = useStudy();
  const entries = boomEntries(tube);
  const ids = Object.keys(entries);
  const inUse = ids.every(
    (id) =>
      study.draft.choices[id] === entries[id] &&
      !study.draft.provisional.includes(id)
  );
  const locked = ids.some((id) => isLocked(study.draft, id));
  const percent = (share: number) => `${toText(share * 100, 0)}%`;
  return (
    <li
      className={`px-5 py-2.5 ${suggested && !inUse ? "bg-attention-wash" : ""}`}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="font-medium text-ink">{sizeLabel(tube)}</span>
        {inUse ? (
          <span className="text-small text-ink-muted">In use</span>
        ) : (
          <Button
            className="flex-none !px-3"
            disabled={locked}
            title={locked ? "Unlock the boom entries first" : undefined}
            aria-label={`Use the ${sizeLabel(tube)} boom`}
            onClick={() =>
              update((current) => ({
                ...current,
                draft: writeChoices(current.draft, entries),
              }))
            }
          >
            Use
          </Button>
        )}
      </div>
      <p className="m-0 text-small text-ink-muted">
        {tube.material.label},{" "}
        <span className="whitespace-nowrap">{massLabel(check.kg)}</span>,{" "}
        {shops.map(({ supplier, source }, i) => (
          <Fragment key={supplier}>
            {i ? " or " : null}
            <a
              className="underline"
              href={source}
              target="_blank"
              rel="noreferrer"
            >
              {supplier}
            </a>
          </Fragment>
        ))}
      </p>
      <p className="m-0 text-small text-ink-muted">
        Uses {percent(check.used.strength)} of strength,{" "}
        {percent(check.used.movement)} of movement
      </p>
      {readChoice(study.draft, BOOM_MOUNT) !== "under" &&
      tube.outerMm > depthMm ? (
        <p className="m-0 text-small text-accent-dark">
          Thicker than the wing, which is {toText(depthMm, 1)} mm deep there.
        </p>
      ) : null}
    </li>
  );
}

function Suggestions({ parts, geometry }: Props) {
  const { wing, thickness, booms } = geometry;
  const front = frontWingOf(geometry);
  // The results above already name what is missing.
  if (!wing || !thickness || boomNeeds(parts, wing, thickness, front).length)
    return null;
  const options = suggestBooms(parts, wing, thickness, front, booms);
  return (
    <PanelSection title="Suggested boom" hint={SUGGESTION_HINT}>
      {options.length ? (
        <>
          <p className="m-0 text-small text-ink-muted">
            {options[0].check.decides === "strength" ? "Strength" : "Movement"}{" "}
            decides the size.
          </p>
          <ul className="-mx-5 m-0 mt-2 list-none p-0">
            {options.map((option, i) => (
              <Option
                key={`${option.tube.material.id} ${sizeLabel(option.tube)}`}
                option={option}
                suggested={i === 0}
                depthMm={wingDepthMm(parts, wing, thickness, front, booms)}
              />
            ))}
          </ul>
        </>
      ) : (
        <p className="m-0 text-small text-accent-dark">
          No tube in the list is long, strong and stiff enough. Bring the motors
          closer to the wing.
        </p>
      )}
    </PanelSection>
  );
}

/** The size of the boom tubes, and whether it is enough for the lift motors. */
export function BoomSize({ parts, geometry }: Props) {
  const lifted = hasLiftRotors(useStudy().study.draft);
  return (
    <>
      <PanelSection
        title={lifted ? "Lift motor booms" : "Tail booms"}
        hint={lifted ? HINT : TAIL_HINT}
      >
        <Results parts={parts} geometry={geometry} />
      </PanelSection>
      {lifted ? <Suggestions parts={parts} geometry={geometry} /> : null}
      <PanelSection title="Boom size">
        <div className="-mx-5">
          <EntryRow field={BOOM_OUTER} />
          <EntryRow field={BOOM_WALL} />
          <ChoiceRows field={BOOM_MATERIAL} />
        </div>
      </PanelSection>
    </>
  );
}
