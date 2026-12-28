import { boomPairs } from "./boom";
import { exportControls, exportTailRibs } from "./controlExport";
import { controlSurfaces } from "./controlSurfaces";
import { geometryOf } from "./designFields";
import { aboveBoom, drawnSize, equipment, type Part } from "./equipment";
import type { Evaluation } from "./evaluate";
import { readChoice } from "./fields";
import { LAYOUT } from "./layoutFields";
import type { Point } from "./mesh";
import { exportStudy } from "./revisions";
import { readRibs, ribSets } from "./ribs";
import { readSpar, sparLine } from "./spar";
import { openStarts, roughMasses, type Starts } from "./starts";
import type { StudyRecord } from "./study";
import { MM_PER_M } from "./tube";

/** Every value the drawing takes that nobody has confirmed. */
function estimatesOf({ draft }: StudyRecord, starts: Starts) {
  return [
    ...openStarts(draft, starts).map(({ field, value, basis }) => ({
      id: field.id,
      label: field.label,
      value,
      unit: "unit" in field ? field.unit : undefined,
      basis,
    })),
    ...draft.provisional.map((id) => {
      const field = starts.byId.get(id)?.field;
      return {
        id,
        label: field?.label,
        value: draft.choices[id],
        unit: field && "unit" in field ? field.unit : undefined,
        basis: "Suggested in the study, not confirmed yet.",
      };
    }),
  ];
}

function partOf(part: Part) {
  const { id, name, kind, point, kg, sizeMm, estimate, pusher, tilts } = part;
  const propDiameterMm = part.propDiameterMm ?? estimate?.propDiameterMm;
  return {
    id,
    name,
    kind,
    at: point,
    sizeMm: drawnSize(part),
    propDiameterMm: propDiameterMm ?? null,
    pusher,
    tilts,
    kg,
    estimated: [
      ...(part.provisional || part.invalid ? ["at"] : []),
      ...(!sizeMm && estimate ? ["sizeMm"] : []),
      ...(part.propDiameterMm === null && propDiameterMm
        ? ["propDiameterMm"]
        : []),
    ],
    basis: sizeMm ? undefined : estimate?.name,
  };
}

/** The airframe and equipment as the 3D view draws them, ready to launch. */
function drawnAircraft(
  study: StudyRecord,
  starts: Starts,
  result: Evaluation | null
) {
  const { draft } = study;
  const { preview } = starts;
  const geometry = geometryOf(preview);
  const { wing, thickness } = geometry;
  if (!readChoice(draft, LAYOUT) || !wing || thickness === null) return null;

  const parts = equipment(
    draft,
    geometry,
    result,
    false,
    preview,
    roughMasses(starts)
  );
  const spar = readSpar(preview);
  const ribs = readRibs(preview);
  const controls = controlSurfaces(preview, geometry);
  const [main, ...tail] =
    ribs.status === "ok"
      ? ribSets(preview, geometry, parts, ribs.ribs, controls)
      : [];
  return {
    note: "Output only. Worked out from `study` when this file was made, and ignored when it is imported. Values nobody has confirmed are in `estimates`, or named in `estimated` on a part.",
    units:
      "Metres and degrees, except where a name ends in Mm or a value has its own unit.",
    axes: "The origin is the wing root leading edge. X points aft, Y right and Z up.",
    terms: {
      stations:
        "Leading edge and chord from the root to one tip. The other side mirrors them. For a fin, y is the height.",
      sections:
        "Body cross-sections. at is a share of the length, width of the widest point, height and rise of the tallest point, and corner of half the shorter side.",
      ribs: "Distance of the middle of each rib from the centreline, or up from the root of a fin. formula is what the rib count formula gives from root to tip.",
      controls:
        "One entry for each control surface, in neutral. bothSides means the left half mirrors it. Each pair runs from the inner to the outer end, or up the fin. hinge is null when the whole surface turns. estimated names each value nobody has entered and its source.",
      parts: "at is the centre. sizeMm is length, width and height.",
    },
    estimates: estimatesOf(study, starts),
    geometry,
    spar:
      spar.status === "ok"
        ? {
            // The left half mirrors this one.
            rightHalf: sparLine(wing),
            outerMm: spar.tube.outerMm,
            wallMm: spar.tube.wallMm,
            material: spar.tube.material.id,
          }
        : null,
    ribs:
      ribs.status === "ok" && main.plan.status === "ok"
        ? {
            eachSideY: main.plan.places,
            thicknessMm: ribs.ribs.thicknessMm,
            material: ribs.ribs.material.id,
            formula: main.formula,
          }
        : null,
    tailRibs: ribs.status === "ok" ? exportTailRibs(tail, ribs.ribs) : [],
    controls: exportControls(preview, controls),
    booms: boomPairs(parts).flatMap((pair) => {
      const { boomMm, boomMaterial } = pair[0];
      if (!boomMm) return [];
      const [from, to] = pair.map((part): Point => {
        const [x, y, z] = part.point;
        return [x, y, z - aboveBoom(part, boomMm) / MM_PER_M];
      });
      return [{ from, to, outerMm: boomMm, material: boomMaterial }];
    }),
    parts: parts.map(partOf),
  };
}

/** The study as it can be imported, with the aircraft it draws beside it. */
export const studyFile = (
  study: StudyRecord,
  starts: Starts,
  result: Evaluation | null
) => ({
  ...exportStudy(study),
  derived: drawnAircraft(study, starts, result),
});
