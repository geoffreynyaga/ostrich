import { GRAVITY_MPS2 } from "../../domain/constants";
import { WOVEN_CARBON_EPOXY } from "../../domain/structures";
import { DESIGNS } from "../model/designs";
import { geometryOf } from "../model/designFields";
import { evaluate } from "../model/evaluate";
import { writeChoices } from "../model/fields";
import { STRUCTURE_MASS_MODE } from "../model/sizingFields";
import {
  readSpar,
  SPAR_MATERIAL,
  SPAR_PLY_0,
  SPAR_PLY_45,
  SPAR_SECTION,
  SPAR_WIDTH,
  sparStructuralCheck,
  vtolSparLoad,
} from "../model/spar";
import { builtUpStructureMass } from "../model/structureMass";
import { createStudy } from "../model/study";
import { loadIn, solveLattice } from "../model/vortexLattice";

const vtolDesign = DESIGNS.find((d) => d.id === "vtol-survey")!;
const handDesign = DESIGNS.find((d) => d.id === "hand-launched-survey")!;

/** Each aircraft with its spar and its lift in cruise, at a lift coefficient of 0.45. */
function loaded(choices: Record<string, string>) {
  const { draft } = createStudy("Loaded", choices);
  const geometry = geometryOf(draft);
  const spar = readSpar(draft);
  const flight = evaluate(draft);
  if (spar.status !== "ok" || flight.status !== "ok")
    throw new Error("The design should calculate.");
  const { strips, ...rest } = solveLattice(geometry)!;
  const cruise = loadIn(
    { strips, ...rest },
    geometry.liftingM2!,
    flight.takeoffKg * GRAVITY_MPS2,
    0.45
  );
  const check = (changes: Record<string, string> = {}) => {
    const changed = readSpar(writeChoices(draft, changes));
    if (changed.status !== "ok") throw new Error(changed.status);
    return sparStructuralCheck(
      writeChoices(draft, changes),
      changed.tube,
      geometry.wing!,
      strips,
      cruise.newtonsPerMetre,
      cruise.pressurePa,
      4
    );
  };
  return { draft, geometry, tube: spar.tube, flight, strips, cruise, check };
}

test("the spar carries 4 g in flight and twice the weight in vertical takeoff", () => {
  const { draft, geometry, tube, flight, strips, cruise, check } = loaded(
    vtolDesign.choices
  );
  const wing = geometry.wing!;
  const from = wing.hold!.sparFrom;
  const cos = Math.cos((2 * Math.PI) / 180);
  let [shear, moment, edge] = [0, 0, 0];
  strips.forEach(({ surface, width }, i) => {
    if (surface !== "wing") return;
    const [inner, outer] = [Math.max(from, edge), edge + width];
    edge = outer;
    if (outer <= from) return;
    const force = 4 * cruise.newtonsPerMetre[i] * (outer - inner);
    shear += force;
    moment += (force * ((inner + outer) / 2 - from)) / cos;
  });
  const found = check();
  expect(found.shearN).toBeCloseTo(shear, 6);
  // The lattice puts each load at its control point, not the middle of the strip.
  expect(found.momentNm / moment).toBeCloseTo(1, 2);

  // The 20 x 2 mm tube, with bending M R / I and shear T R / J + 2 V / A.
  const area = (Math.PI / 4) * (0.02 ** 2 - 0.016 ** 2);
  const inertia = (Math.PI / 64) * (0.02 ** 4 - 0.016 ** 4);
  const { axialStrengthPa, shearStrengthPa } = WOVEN_CARBON_EPOXY;
  expect(found.axialStrengthIndex).toBeCloseTo(
    (found.momentNm * 0.01) / inertia / axialStrengthPa,
    6
  );
  // The spar is on the quarter chord, so only the section moment twists it.
  const { chord } = wing.stations[0];
  const twist =
    0.05 * cruise.pressurePa * chord ** 2 * (geometry.spanM! / 2 - from);
  expect(found.shearStrengthIndex).toBeCloseTo(
    ((twist * 0.01) / (2 * inertia) + (2 * shear) / area) / shearStrengthPa,
    6
  );
  expect(check({ sparWall: "0.2" }).bucklingIndex).toBeGreaterThan(
    found.bucklingIndex * 3
  );

  const boomY = 0.32646;
  const hover = vtolSparLoad(draft, tube, wing, boomY, flight.takeoffKg, 2)!;
  const weightN = flight.takeoffKg * GRAVITY_MPS2;
  expect(hover.boomForceN).toBeCloseTo(weightN, 6);
  expect(hover.momentNm).toBeCloseTo((weightN * (boomY - from)) / cos, 6);
});

test("the section and ply entries change a laminate spar as they would the real one", () => {
  const { check } = loaded(handDesign.choices);
  const at = (ply0: string, ply45: string, section = "box") =>
    check({
      [SPAR_MATERIAL.id]: "composite",
      [SPAR_SECTION.id]: section,
      [SPAR_WIDTH.id]: "14",
      [SPAR_PLY_0.id]: ply0,
      [SPAR_PLY_45.id]: ply45,
    });
  const base = at("0.5", "0.2");
  expect(at("0.7", "0.2").tipMm).toBeLessThan(base.tipMm);
  expect(at("0.5", "0.4").shearStrengthIndex).toBeLessThan(
    base.shearStrengthIndex
  );
  expect(at("0.5", "0.2", "ibeam").massPerLengthKgM).toBeLessThan(
    base.massPerLengthKgM
  );
});

test("closes built-up structural mass (spar + ribs + booms + skin) into drone sizing", () => {
  const shareDraft = createStudy("VTOL", vtolDesign.choices).draft;
  const builtUpDraft = writeChoices(shareDraft, {
    [STRUCTURE_MASS_MODE.id]: "builtup",
  });

  const builtUp = builtUpStructureMass(builtUpDraft);
  expect(builtUp).not.toBeNull();
  expect(builtUp!.sparKg).toBeGreaterThan(0);
  expect(builtUp!.skinKg).toBeGreaterThan(0);
  expect(builtUp!.totalKg).toBeCloseTo(
    builtUp!.sparKg + builtUp!.ribsKg + builtUp!.boomsKg + builtUp!.skinKg,
    9
  );

  const shareEval = evaluate(shareDraft);
  const builtUpEval = evaluate(builtUpDraft);
  expect(shareEval.status).toBe("ok");
  expect(builtUpEval.status).toBe("ok");
  if (shareEval.status !== "ok" || builtUpEval.status !== "ok") return;

  const structItem = builtUpEval.items.find((i) => i.label === "Structure");
  expect(structItem?.kg).toBeCloseTo(builtUp!.totalKg, 6);

  const structEvidence = builtUpEval.evidence.find(
    (e) => e.id === "structure"
  );
  expect(structEvidence?.finding).toBe("met");
  expect(structEvidence?.detail).toContain("built-up airframe mass");
});
