import { useState } from "react";

import { Hint } from "../../components/sheet/Hint";
import { openingNeeded } from "../model/access";
import type { ViewCheck } from "../model/cameraView";
import type { Geometry } from "../model/designFields";
import type { Part } from "../model/equipment";
import {
  clearChoice,
  isLocked,
  readChoice,
  toText,
  writeChoices,
  type ChoiceField,
} from "../model/fields";
import {
  canPlace,
  clearPlace,
  matchMirror,
  toCentre,
} from "../model/placementMoves";
import { measureText, type Finding } from "../model/spatial";
import { isInternal } from "../model/packaging";
import type { SpatialContext } from "../model/spatialContext";
import {
  CAMERA_ACROSS,
  CAMERA_ALONG,
  CAMERA_LOOK,
  isCamera,
  isRemovable,
  openingSides,
  readRemoval,
  removalFields,
} from "../model/spatialFields";
import { useStudy } from "../state/StudyProvider";
import { Button, SELECT } from "./controls";
import { EntryRow } from "./EntryRow";
import { PanelSection } from "./StepFrame";

type Changes = Record<string, string>;

/** The findings that another place for the part can settle. */
const PLACE_RULES = [
  "containment",
  "tube",
  "overlap",
  "rack",
  "compass",
  "boom",
];

/** Moves for one part, and what is wrong with where it is now. */
export function PartFit({
  part,
  parts,
  geometry,
  findings,
  write,
}: {
  part: Part;
  parts: Part[];
  geometry: Geometry;
  findings: Finding[];
  write: (values: Changes) => void;
}) {
  const { draft } = useStudy().study;
  const [searched, setSearched] = useState<{
    draft: typeof draft;
    id: string;
  } | null>(null);
  const own = findings.filter(({ ids }) => ids.includes(part.id));
  const centre = toCentre(draft, part, parts);
  const match = matchMirror(draft, part, parts);
  const stuck = own.some(({ rule }) => PLACE_RULES.includes(rule));
  const nowhere = searched?.draft === draft && searched.id === part.id;
  const findPlace = () => {
    const place = clearPlace(draft, geometry, parts, part);
    if (place) write(place);
    else setSearched({ draft, id: part.id });
  };
  const moves = own.flatMap(({ ids, move }) =>
    move && ids[0] === part.id ? [move] : []
  );
  const searches = stuck && canPlace(draft, part);
  if (!own.length && !centre && !match) return null;
  return (
    <div className="mt-3 flex flex-col gap-2.5">
      {own.map(({ rule, message, severity, measures }) => (
        <div key={`${rule} ${message}`} className="text-small">
          <p
            className={`m-0 ${severity === "problem" ? "text-accent-dark" : "text-ink-body"}`}
          >
            {message}
          </p>
          {measures.map((measure) => (
            <p key={measure.label} className="m-0 text-ink-muted">
              {measureText(measure)}
            </p>
          ))}
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        {searches ? (
          <Button onClick={findPlace}>Move to a clear place</Button>
        ) : null}
        {moves.map(({ label, changes }) => (
          <Button key={label} onClick={() => write(changes)}>
            {label}
          </Button>
        ))}
        {centre ? (
          <Button onClick={() => write(centre)}>Move to centreline</Button>
        ) : null}
        {match ? (
          <Button onClick={() => write(match)}>Match the other side</Button>
        ) : null}
      </div>
      {nowhere ? (
        <p role="status" className="m-0 text-small text-ink-body">
          No clear place in this airframe. Make the part smaller or the airframe
          larger.
        </p>
      ) : null}
    </div>
  );
}

/** An optional choice, blank until a person wants it checked. */
function OptionalChoice({ field }: { field: ChoiceField }) {
  const { study, update } = useStudy();
  const { draft } = study;
  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <span className="flex items-center gap-2">
        <label htmlFor={field.id}>{field.label}</label>
        <Hint
          inputId={field.id}
          spec={{ label: field.label, body: field.hint }}
        />
      </span>
      <select
        id={field.id}
        className={SELECT}
        value={readChoice(draft, field) ?? ""}
        disabled={isLocked(draft, field.id)}
        onChange={({ target: { value } }) =>
          update((current) => ({
            ...current,
            draft: value
              ? writeChoices(current.draft, { [field.id]: value })
              : clearChoice(current.draft, field.id),
          }))
        }
      >
        <option value="">Not checked</option>
        {field.options.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </div>
  );
}

const SIDES = ["long", "wide", "high"];

/** How the selected part comes out, with the opening it needs. */
export function PartRemoval({
  part,
  context,
}: {
  part: Part;
  context: SpatialContext;
}) {
  const { draft } = context;
  if (!isRemovable(part)) return null;
  const { way, sides } = removalFields(part.id);
  const removal = readRemoval(draft, part.id);
  const opens = removal && isInternal(draft, part);
  return (
    <PanelSection title="Removal">
      <OptionalChoice field={way} />
      {opens ? (
        <>
          {part.sizeMm ? (
            <p className="m-0 py-1 text-small text-ink-muted">
              Needs an opening{" "}
              {openingNeeded(context, part, removal.way)
                .map(
                  (mm, i) =>
                    `${toText(mm, 1)} mm ${SIDES[openingSides(removal.way)[i]]}`
                )
                .join(" and ")}
            </p>
          ) : null}
          {openingSides(removal.way).map((side) => (
            <EntryRow key={sides[side].id} field={sides[side]} />
          ))}
        </>
      ) : null}
    </PanelSection>
  );
}

/** The view of a camera past the aircraft. */
export function CameraCheck({
  part,
  checks,
}: {
  part: Part;
  checks: ViewCheck[];
}) {
  if (!isCamera(part)) return null;
  const check = checks.find(({ camera }) => camera.id === part.id);
  return (
    <PanelSection title="Camera view">
      <OptionalChoice field={CAMERA_LOOK} />
      <EntryRow field={CAMERA_ACROSS} />
      <EntryRow field={CAMERA_ALONG} />
      {check ? (
        <dl className="m-0 flex flex-col gap-1 pt-2 [&>div]:flex [&>div]:justify-between [&>div]:gap-3 [&_dd]:m-0 [&_dd]:text-right [&_dd]:text-ink [&_dt]:text-ink-muted">
          <div>
            <dt>Clear view</dt>
            <dd>{toText(check.clearPct, 0)}%</dd>
          </div>
          {check.blockers.map(({ name, pct }) => (
            <div key={name}>
              <dt>Blocked by {name}</dt>
              <dd>{toText(pct, 0)}%</dd>
            </div>
          ))}
          {check.windowMm ? (
            <div>
              <dt>Window in the skin</dt>
              <dd>
                {check.windowMm.map((mm) => toText(mm, 0)).join(" × ")} mm
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}
    </PanelSection>
  );
}
