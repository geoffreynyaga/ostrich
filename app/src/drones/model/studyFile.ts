import { exportControls, exportTailRibs } from "./controlExport";
import { controlSurfaces } from "./controlSurfaces";
import { readRibs, ribSets, ribsKg } from "./ribs";
import { frontWingOf, geometryOf } from "./designFields";
import { partsOn } from "./hover";
import { equipment } from "./equipment";
import type { Evaluation } from "./evaluate";
import { readChoice } from "./fields";
import { LAYOUT } from "./layoutFields";
import { exportStudy } from "./revisions";
import { evaluateRules } from "./rulesRegistry";
import { openStarts, roughMasses, type Starts } from "./starts";
import { studyAirfoils } from "./studyAirfoils";
import type { StudyRecord } from "./study";
import {
  balanceAndInertiaExport,
  bodyExport,
  boomsExport,
  clearancesExport,
  conflictsExport,
  extentsExport,
  landingGearExport,
  massExport,
  materialsExport,
  mountsExport,
  notModelled,
  partsExport,
  productsExport,
  ribsExport,
  sparExport,
  surfacesExport,
} from "./studyExport";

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

/** The airframe and equipment as the 3D view draws them, ready to launch. */
function drawnAircraft(
  study: StudyRecord,
  starts: Starts,
  result: Evaluation | null
) {
  const { draft } = study;
  const { preview } = starts;
  const geometry = geometryOf(preview);
  const { wing, body, thickness } = geometry;
  if (!readChoice(draft, LAYOUT) || !wing || thickness === null) return null;

  const rough = roughMasses(starts);
  const parts = equipment(draft, geometry, result, false, preview, rough);
  const landingParts = equipment(draft, geometry, result, true, preview, rough);
  const front = frontWingOf(geometry);
  const spar = sparExport(preview, wing, thickness);
  const frontSpar = front ? sparExport(preview, front, thickness) : null;
  const controls = controlSurfaces(preview, geometry, parts);
  const reading = readRibs(preview);
  const [main, ...others] =
    reading.status === "ok"
      ? ribSets(preview, geometry, parts, reading.ribs, controls)
      : [];
  const ribs =
    main && reading.status === "ok"
      ? ribsExport(
          preview,
          main,
          thickness,
          parts,
          reading.ribs,
          geometry.booms
        )
      : null;
  const frontSet = others.find(({ on }) => on.id === front?.id);
  const tail = others.filter((set) => set !== frontSet);
  const frontRibs =
    frontSet && reading.status === "ok"
      ? ribsExport(
          preview,
          frontSet,
          thickness,
          partsOn(frontSet.on, parts),
          reading.ribs
        )
      : null;
  const tailKg =
    reading.status === "ok"
      ? tail.reduce(
          (sum, { on, plan }) =>
            plan.status === "ok"
              ? sum + ribsKg(preview, on, thickness, plan.places, reading.ribs)
              : sum,
          0
        )
      : 0;
  const booms = boomsExport(
    preview,
    wing,
    body,
    thickness,
    parts,
    front,
    geometry.booms
  );
  const boomsKg = booms.reduce((sum, { kg }) => sum + kg, 0);
  const surfaces = surfacesExport(draft, geometry);
  const { balance, inertiaKgM2 } = balanceAndInertiaExport(
    draft,
    parts,
    landingParts
  );

  return {
    note: "Output only. Worked out from `study` when this file was made, and ignored when it is imported. Values nobody has confirmed are in `estimates`, or named in `estimated` on a part.",
    units:
      "Metres and degrees, except where a name ends in Mm or a value has its own unit.",
    axes: "The origin is the wing root leading edge. X points aft, Y right and Z up.",
    terms: {
      stations:
        "Leading edge, chord and height above the root, from the root to one tip. The height comes from the dihedral of each panel. The other side mirrors them. For a fin, y is the height.",
      sections:
        "Body cross-sections. at is a share of the length, width of the widest point, height and rise of the tallest point, and corner of half the shorter side.",
      ribs: "Distance of the middle of each rib from the centreline, or up from the root of a fin. formula is what the rib count formula gives from root to tip.",
      controls:
        "One entry for each control surface, in neutral. bothSides means the left half mirrors it. Each pair runs from the inner to the outer end, or up the fin. hinge is null when the whole surface turns. estimated names each value nobody has entered and its source.",
      parts: "at is the centre. sizeMm is length, width and height.",
      airfoils:
        "coordinates are [x, z] fractions of chord, upper surface then lower, scaled to thickness.",
    },
    estimates: estimatesOf(study, starts),
    geometry,
    airfoils: studyAirfoils(draft, geometry),
    body: bodyExport(body),
    ...surfaces,
    spar,
    ribs,
    ...(front && { frontSpar, frontRibs }),
    tailRibs: reading.status === "ok" ? exportTailRibs(tail, reading.ribs) : [],
    controls: exportControls(preview, controls),
    booms,
    landingGear: landingGearExport(parts),
    parts: partsExport(draft, parts),
    products: productsExport(draft),
    mounts: mountsExport(body, parts),
    clearancesMm: clearancesExport(geometry, parts),
    conflicts: [
      ...conflictsExport(spar, booms),
      ...conflictsExport(frontSpar, booms),
    ],
    extents: extentsExport(geometry, thickness, parts),
    ...materialsExport(draft, preview, parts),
    massKg: massExport(
      draft,
      result,
      spar ? spar.kg + (frontSpar?.kg ?? 0) : null,
      ribs ? ribs.kg + (frontRibs?.kg ?? 0) + tailKg : null,
      boomsKg
    ),
    balance,
    inertiaKgM2,
    diagnostics: evaluateRules(draft, result),
    notModelled: notModelled(parts),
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
