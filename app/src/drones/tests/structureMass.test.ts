import { GRAVITY_MPS2 } from "../../domain/constants";
import { boomPairs } from "../model/boom";
import { DESIGNS } from "../model/designs";
import { geometryOf } from "../model/designFields";
import { equipment } from "../model/equipment";
import { evaluate } from "../model/evaluate";
import { writeChoices } from "../model/fields";
import { STRUCTURE_MASS_MODE } from "../model/sizingFields";
import {
  readSpar,
  SPAR_MATERIAL,
  SPAR_PLY_0,
  SPAR_PLY_45,
  SPAR_SECTION,
  SPAR_WALL,
  SPAR_WIDTH,
  sparStructuralCheck,
  vtolSparLoad,
} from "../model/spar";
import { builtUpStructureMass } from "../model/structureMass";
import { createStudy } from "../model/study";
import { loadIn, solveLattice } from "../model/vortexLattice";

const vtolDesign = DESIGNS.find((d) => d.id === "vtol-survey")!;
const handDesign = DESIGNS.find((d) => d.id === "hand-launched-survey")!;

describe("drone spar buckling, torsion, sections, VTOL loads, and structural mass closure", () => {
  it("evaluates bending, shear/torsion, and tube crippling buckling on a wing spar", () => {
    const draft = createStudy("VTOL", vtolDesign.choices).draft;
    const geometry = geometryOf(draft);
    const spar = readSpar(draft);
    expect(spar.status).toBe("ok");
    if (spar.status !== "ok") return;
    const ev = evaluate(draft);
    expect(ev.status).toBe("ok");
    if (ev.status !== "ok") return;

    const lattice = solveLattice(geometry)!;
    const cruise = loadIn(
      lattice,
      geometry.liftingM2!,
      ev.takeoffKg * GRAVITY_MPS2,
      0.45
    );
    const check = sparStructuralCheck(
      draft,
      spar.tube,
      geometry.wing!,
      lattice.strips,
      cruise.newtonsPerMetre,
      cruise.pressurePa,
      4
    );

    expect(check.momentNm).toBeGreaterThan(0);
    expect(check.shearN).toBeGreaterThan(0);
    expect(Math.abs(check.torqueNm)).toBeGreaterThan(0);
    expect(check.axialStrengthIndex).toBeGreaterThan(0);
    expect(check.shearStrengthIndex).toBeGreaterThan(0);
    expect(check.bucklingIndex).toBeGreaterThan(0);

    // Thinning the tube wall sharply raises the buckling index relative to axial strength
    const thinDraft = writeChoices(draft, { [SPAR_WALL.id]: "0.2" });
    const thinSpar = readSpar(thinDraft);
    expect(thinSpar.status).toBe("ok");
    if (thinSpar.status !== "ok") return;
    const thinCheck = sparStructuralCheck(
      thinDraft,
      thinSpar.tube,
      geometry.wing!,
      lattice.strips,
      cruise.newtonsPerMetre,
      cruise.pressurePa,
      4
    );
    expect(thinCheck.bucklingIndex).toBeGreaterThan(check.bucklingIndex * 3);
  });

  it("supports box, I-beam, and 0/45/90 composite laminate spar configurations", () => {
    const baseDraft = createStudy("Hand", handDesign.choices).draft;
    const boxDraft = writeChoices(baseDraft, {
      [SPAR_MATERIAL.id]: "composite",
      [SPAR_SECTION.id]: "box",
      [SPAR_WIDTH.id]: "14",
      [SPAR_PLY_0.id]: "0.7",
      [SPAR_PLY_45.id]: "0.2",
    });
    const ibeamDraft = writeChoices(boxDraft, { [SPAR_SECTION.id]: "ibeam" });

    const geometry = geometryOf(boxDraft);
    const spar = readSpar(boxDraft);
    expect(spar.status).toBe("ok");
    if (spar.status !== "ok") return;
    const ev = evaluate(boxDraft);
    expect(ev.status).toBe("ok");
    if (ev.status !== "ok") return;
    const lattice = solveLattice(geometry)!;
    const cruise = loadIn(
      lattice,
      geometry.liftingM2!,
      ev.takeoffKg * GRAVITY_MPS2,
      0.45
    );

    const boxCheck = sparStructuralCheck(
      boxDraft,
      spar.tube,
      geometry.wing!,
      lattice.strips,
      cruise.newtonsPerMetre,
      cruise.pressurePa,
      4
    );
    const ibeamCheck = sparStructuralCheck(
      ibeamDraft,
      spar.tube,
      geometry.wing!,
      lattice.strips,
      cruise.newtonsPerMetre,
      cruise.pressurePa,
      4
    );

    expect(boxCheck.sectionKind).toBe("box");
    expect(ibeamCheck.sectionKind).toBe("ibeam");
    expect(boxCheck.massPerLengthKgM).toBeGreaterThan(
      ibeamCheck.massPerLengthKgM
    );
  });

  it("computes VTOL takeoff wing-spar bending load for wing-mounted lift booms", () => {
    const draft = createStudy("VTOL", vtolDesign.choices).draft;
    const geometry = geometryOf(draft);
    const spar = readSpar(draft);
    expect(spar.status).toBe("ok");
    if (spar.status !== "ok") return;
    const ev = evaluate(draft);
    expect(ev.status).toBe("ok");
    if (ev.status !== "ok") return;

    const parts = equipment(draft, geometry, ev);
    const pairs = boomPairs(parts, geometry.booms);
    const boomOffsetM =
      geometry.booms?.y ??
      (pairs.length > 0 ? Math.abs(pairs[0][0].point[1]) : null);
    const vtol = vtolSparLoad(
      draft,
      spar.tube,
      geometry.wing!,
      boomOffsetM,
      ev.takeoffKg,
      2.0
    );
    expect(vtol).not.toBeNull();
    expect(vtol!.boomForceN).toBeGreaterThan(0);
    expect(vtol!.momentNm).toBeGreaterThan(0);
    expect(vtol!.maxFailureIndex).toBeGreaterThan(0);
  });

  it("closes built-up structural mass (spar + ribs + booms + skin) into drone sizing", () => {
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
});
