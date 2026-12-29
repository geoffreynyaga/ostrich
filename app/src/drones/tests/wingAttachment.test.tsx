import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";

import { GRAVITY_MPS2 } from "../../domain/constants";
import { cadAssembly } from "../model/cad";
import { cadStep } from "../model/cadStep";
import { geometryOf } from "../model/designFields";
import { DESIGNS } from "../model/designs";
import { ruledOut } from "../model/engine";
import { equipment } from "../model/equipment";
import { evaluate } from "../model/evaluate";
import { writeChoices } from "../model/fields";
import { partInertia } from "../model/inertia";
import { outlinesOf, partFaces, SMOOTH } from "../model/mesh";
import { clashes } from "../model/packaging";
import { wingFieldsOf } from "../model/requirements";
import { exportStudy, readStudyFile } from "../model/revisions";
import { readRibs, ribFaces, ribPlaces, type Ribs } from "../model/ribs";
import { readSpar, sparLine, sparLoad } from "../model/spar";
import { startsOf } from "../model/starts";
import { createStudy } from "../model/study";
import { tubeKg } from "../model/tube";
import { loadIn, solveLattice } from "../model/vortexLattice";
import { sparTubes } from "../model/wingBuild";
import { changeWing } from "../model/wingChange";
import { BOOM_MOUNT, WING_PARTS } from "../model/wingFields";
import { wingLoads } from "../model/wingLoads";
import { skinHalfWidth } from "../model/wingRoot";
import { renderDrones } from "./renderDrones";

const vtolDesign = DESIGNS.find(({ id }) => id === "vtol-survey")!;
const handDesign = DESIGNS.find(({ id }) => id === "hand-launched-survey")!;
const wingDesign = DESIGNS.find(({ id }) => id === "tail-sitter-inspection")!;

const studyWith = (
  choices: Record<string, string>,
  overrides: Record<string, string> = {}
) => {
  const { draft } = createStudy("Test", { ...choices, ...overrides });
  const geometry = geometryOf(draft);
  const parts = equipment(draft, geometry, null);
  return { draft, geometry, parts };
};

test("no wing, rib, or spar geometry lies inside the body with frame attachment", () => {
  const { draft, geometry, parts } = studyWith(vtolDesign.choices);
  const { wing, body, thickness } = geometry;
  expect(body).not.toBeNull();

  // 3D wing faces stay on or outside the body skin.
  const wingPart = partFaces(geometry, thickness!, SMOOTH).find(
    ({ id }) => id === "wing"
  )!;
  for (const [x, y, z] of wingPart.faces.flat())
    expect(Math.abs(y)).toBeGreaterThanOrEqual(
      skinHalfWidth(body!, x, z) - 1e-4
    );

  // Plan outlines stay on or outside the body skin.
  const wingOutlines = outlinesOf({ ...geometry, surfaces: [] });
  expect(wingOutlines).toHaveLength(2);
  for (const [x, y, z] of wingOutlines.flat())
    expect(Math.abs(y)).toBeGreaterThanOrEqual(
      skinHalfWidth(body!, x, z) - 1e-4
    );

  // Ribs stay outside the body skin.
  const { ribs } = readRibs(draft) as { ribs: Ribs };
  const places = ribPlaces(wing!, body, parts, ribs);
  for (const [x, y, z] of ribFaces(wing!, thickness!, places, ribs, body).flat())
    expect(Math.abs(y)).toBeGreaterThanOrEqual(
      skinHalfWidth(body!, x, z) - 1e-4
    );

  // Spar line and all spar pieces stay outside the body skin.
  const spar = readSpar(draft);
  expect(spar.status).toBe("ok");
  if (spar.status !== "ok") return;
  const [from] = sparLine(wing!);
  expect(from[1]).toBeGreaterThan(skinHalfWidth(body!, from[0], from[2]));
  for (const tube of sparTubes(geometry, parts, spar.tube.outerMm)) {
    for (const end of [tube.from, tube.to])
      expect(Math.abs(end[1])).toBeGreaterThan(
        skinHalfWidth(body!, end[0], end[2])
      );
  }

  // Equipment placed in the body at the quarter-chord is not flagged for a spar clash.
  const centered = writeChoices(draft, {
    "equipment.battery.x": "81.9",
    "equipment.battery.y": "0",
    "equipment.battery.z": "0",
  });
  const centeredGeom = geometryOf(centered);
  const centeredParts = equipment(centered, centeredGeom, null);
  expect(clashes(centered, centeredGeom, centeredParts)).toEqual([]);

  // Airframe inertia computes cleanly from the skin-mounted wing.
  const evalResult = evaluate(draft);
  expect(evalResult.status).toBe("ok");
  if (evalResult.status !== "ok") return;
  const weighted = equipment(draft, geometry, evalResult);
  const inertia = partInertia(weighted, [0.08, 0, 0], geometry, thickness!);
  expect(inertia.rollKgM2).toBeGreaterThan(0);
});

test("aerodynamic reference geometry and lift are unchanged by physical attachment choices", () => {
  const variants = [
    { wingHold: "frames", wingParts: "two", boomMount: "between" },
    { wingHold: "tube", wingParts: "one", boomMount: "under" },
    { wingHold: "tubes", wingParts: "two", boomMount: "under" },
  ];
  const results = variants.map((overrides) => {
    const { geometry } = studyWith(vtolDesign.choices, overrides);
    const lattice = solveLattice(geometry)!;
    const load = loadIn(lattice, geometry.liftingM2!, 100, 0.5);
    return {
      areaM2: geometry.areaM2,
      spanM: geometry.spanM,
      mac: geometry.mac,
      neutralX: lattice.neutralX,
      spanEfficiency: lattice.spanEfficiency,
      angleDeg: load.angleDeg,
      rootBendingNm: load.rootBendingNm,
      newtonsPerMetre: load.newtonsPerMetre,
    };
  });
  for (const other of results.slice(1)) expect(other).toEqual(results[0]);
});

test("a layout without a body keeps a continuous wing and disallows two parts without booms", () => {
  const { draft, geometry, parts } = studyWith(wingDesign.choices);
  expect(geometry.body).toBeNull();
  expect(wingFieldsOf(draft)).toEqual([]);

  const wingFaces = partFaces(geometry, geometry.thickness!, SMOOTH).find(
    ({ id }) => id === "wing"
  )!.faces;
  const minAbsY = Math.min(...wingFaces.flat().map(([, y]) => Math.abs(y)));
  expect(minAbsY).toBe(0);
  expect(sparLine(geometry.wing!)[0][1]).toBe(0);

  const assembly = cadAssembly({ draft, geometry, parts, issues: [] });
  const names = assembly.bodies.map(({ name }) => name);
  expect(names).toContain("Wing");
  expect(names).not.toContain("Wing, left");
  expect(names).not.toContain("Front wing frame");
  expect(() => cadStep(assembly)).not.toThrow();

  expect(ruledOut(draft, WING_PARTS.id, "two")).toMatch(/join at a boom/i);
});

test("without lift booms, two parts are unavailable with a reason and boom mount is not asked", () => {
  const { draft } = studyWith(handDesign.choices);
  expect(ruledOut(draft, WING_PARTS.id, "two")).toBe(
    "The two parts join at a boom, and this aircraft has none."
  );
  const asked = wingFieldsOf(draft).map(({ id }) => id);
  expect(asked).toContain("wingHold");
  expect(asked).not.toContain(WING_PARTS.id);
  expect(asked).not.toContain(BOOM_MOUNT.id);
});

test("two parts with boom between and one or two parts with boom under both clear the spar and export closed STEP solids", () => {
  // Default VTOL survey: two parts, boom between.
  const between = studyWith(vtolDesign.choices);
  expect(clashes(between.draft, between.geometry, between.parts)).toEqual([]);
  const betweenAsm = cadAssembly({ ...between, issues: [] });
  const betweenNames = betweenAsm.bodies.map(({ name }) => name);
  expect(betweenNames).toEqual(
    expect.arrayContaining([
      "Inner wing, left",
      "Outer wing, left",
      "Inner wing, right",
      "Outer wing, right",
      "Wing joint piece, left",
      "Wing joint piece, right",
      "Inner wing spar, left",
      "Outer wing spar, left",
      "Inner wing spar, right",
      "Outer wing spar, right",
      "Front wing frame",
      "Rear wing frame",
      "Torque peg, left",
      "Torque peg, right",
    ])
  );
  expect(() => cadStep(betweenAsm)).not.toThrow();

  // Switch to one part: changeWing moves boomMount to "under" and drops lift motor z.
  const starts = startsOf(between.draft);
  const onePartDraft = changeWing(between.draft, starts.preview, {
    [WING_PARTS.id]: "one",
  });
  expect(onePartDraft.choices[BOOM_MOUNT.id]).toBe("under");
  const oneGeom = geometryOf(onePartDraft);
  const oneParts = equipment(onePartDraft, oneGeom, null);
  expect(clashes(onePartDraft, oneGeom, oneParts)).toEqual([]);
  const oneAsm = cadAssembly({
    draft: onePartDraft,
    geometry: oneGeom,
    parts: oneParts,
    issues: [],
  });
  const oneNames = oneAsm.bodies.map(({ name }) => name);
  expect(oneNames).toEqual(
    expect.arrayContaining([
      "Wing, left",
      "Wing, right",
      "Wing spar, left",
      "Wing spar, right",
      "Boom saddle, left",
      "Boom saddle, right",
      "Front wing frame",
      "Rear wing frame",
    ])
  );
  expect(oneNames).not.toContain("Wing joint piece, left");
  expect(() => cadStep(oneAsm)).not.toThrow();

  // Two parts with boom under: exports both joint pieces and boom saddles.
  const twoUnderDraft = changeWing(
    onePartDraft,
    startsOf(onePartDraft).preview,
    {
      [WING_PARTS.id]: "two",
    }
  );
  const twoUnderGeom = geometryOf(twoUnderDraft);
  const twoUnderParts = equipment(twoUnderDraft, twoUnderGeom, null);
  expect(clashes(twoUnderDraft, twoUnderGeom, twoUnderParts)).toEqual([]);
  const twoUnderAsm = cadAssembly({
    draft: twoUnderDraft,
    geometry: twoUnderGeom,
    parts: twoUnderParts,
    issues: [],
  });
  const twoUnderNames = twoUnderAsm.bodies.map(({ name }) => name);
  expect(twoUnderNames).toEqual(
    expect.arrayContaining([
      "Inner wing, left",
      "Outer wing, left",
      "Wing joint piece, left",
      "Boom saddle, left",
    ])
  );
  expect(() => cadStep(twoUnderAsm)).not.toThrow();
});

test("clashes between boom, spar, wing and servos are reported", () => {
  // Boom too thick to fit inside the wing when mounted between parts.
  const fatBoom = studyWith(vtolDesign.choices, { boomOuter: "60" });
  expect(
    clashes(fatBoom.draft, fatBoom.geometry, fatBoom.parts).map(
      ({ message }) => message
    )
  ).toEqual(
    expect.arrayContaining([
      expect.stringMatching(/left lift boom does not fit inside the wing/i),
      expect.stringMatching(/right lift boom does not fit inside the wing/i),
    ])
  );

  // Boom mounted under the wing but left at the wing centreline hits the spar.
  const highUnder = studyWith(vtolDesign.choices, {
    wingParts: "one",
    boomMount: "under",
  });
  expect(
    clashes(highUnder.draft, highUnder.geometry, highUnder.parts).map(
      ({ message }) => message
    )
  ).toEqual(
    expect.arrayContaining([
      expect.stringMatching(/left lift boom passes through the wing spar/i),
    ])
  );

  // Servo placed inside the joint piece is flagged.
  const trappedServo = studyWith(vtolDesign.choices, {
    "equipment.right.y": "326",
  });
  expect(
    clashes(trappedServo.draft, trappedServo.geometry, trappedServo.parts).map(
      ({ message }) => message
    )
  ).toEqual(
    expect.arrayContaining([
      expect.stringMatching(
        /is inside the joint piece at the right lift boom/i
      ),
    ])
  );
});

test("joint loads and spar length, mass and tip deflection follow the new geometry", () => {
  const evalResult = evaluate(createStudy("Eval", vtolDesign.choices).draft);
  expect(evalResult.status).toBe("ok");
  if (evalResult.status !== "ok") return;
  const leg = evalResult.energy.packs[0].phases[0];

  const frames = studyWith(vtolDesign.choices);
  const through = studyWith(vtolDesign.choices, {
    wingHold: "tube",
    wingParts: "one",
    boomMount: "under",
  });
  const spar = readSpar(frames.draft);
  expect(spar.status).toBe("ok");
  if (spar.status !== "ok") return;

  const lattice = solveLattice(frames.geometry)!;
  const cruise = loadIn(
    lattice,
    frames.geometry.liftingM2!,
    leg.massKg * GRAVITY_MPS2,
    leg.liftCoefficient
  );

  const loads = wingLoads(
    frames.geometry,
    frames.parts,
    lattice,
    cruise,
    4,
    0,
    spar.tube
  );
  expect(loads.body).not.toBeNull();
  expect(loads.body!.momentNm).toBeGreaterThan(0);
  expect(loads.body!.shearN).toBeGreaterThan(0);
  expect(loads.rearN).not.toBeNull();
  expect(loads.joint).not.toBeNull();
  expect(loads.joint!.inner.momentNm).toBeGreaterThan(
    loads.joint!.outer.momentNm
  );
  expect(loads.joint!.inner.shearN).toBeGreaterThan(loads.joint!.outer.shearN);
  expect(loads.joint!.inner.strength!.share).toBeGreaterThan(
    loads.joint!.outer.strength!.share
  );

  // Shorter cantilever and boom cutout reduce spar mass and tip deflection.
  const massOf = (state: ReturnType<typeof studyWith>) =>
    sparTubes(state.geometry, state.parts, spar.tube.outerMm).reduce(
      (sum, { from, to }) =>
        sum + tubeKg(spar.tube, Math.hypot(...from.map((n, i) => to[i] - n))),
      0
    );
  const framesBent = sparLoad(
    spar.tube,
    frames.geometry.wing!,
    lattice.strips,
    cruise.newtonsPerMetre,
    4
  );
  const throughBent = sparLoad(
    spar.tube,
    through.geometry.wing!,
    lattice.strips,
    cruise.newtonsPerMetre,
    4
  );
  expect(massOf(frames)).toBeLessThan(massOf(through));
  expect(framesBent.tipMm).toBeLessThan(throughBent.tipMm);
  expect(framesBent.momentNm).toBeLessThan(throughBent.momentNm);
});

test("an older saved study without wing joint entries still opens, previews, and calculates once confirmed", async () => {
  const legacyChoices = { ...vtolDesign.choices };
  delete legacyChoices.wingHold;
  delete legacyChoices.wingParts;
  delete legacyChoices.boomMount;

  const exported = JSON.stringify(
    exportStudy(createStudy("Legacy VTOL", legacyChoices))
  );
  const imported = await readStudyFile(exported);
  const starts = startsOf(imported.draft);
  expect(starts.byId.get("wingHold")?.value).toBe("frames");
  expect(starts.byId.get("wingParts")?.value).toBe("two");
  expect(starts.byId.get("boomMount")?.value).toBe("between");

  // Unconfirmed legacy study has no false spar clash inside the body.
  const exactGeom = geometryOf(imported.draft);
  const exactParts = equipment(
    imported.draft,
    exactGeom,
    null,
    false,
    starts.preview
  );
  expect(clashes(imported.draft, exactGeom, exactParts)).toEqual([]);

  // Opens on Equipment -> Wing joints and shows suggested choices to confirm.
  const user = userEvent.setup();
  renderDrones("/equipment", imported);
  const menu = await screen.findByRole("group", { name: "Equipment sections" });
  await user.click(within(menu).getByRole("button", { name: "Wing joints" }));
  expect(screen.getByRole("heading", { name: "Wing joints" })).toBeVisible();
  expect(screen.getByText(/Needs confirmed wing joint choices/i)).toBeVisible();

  for (const label of [
    "Confirm wings held by",
    "Confirm parts in each wing",
    "Confirm boom meets the wing",
  ]) {
    await user.click(screen.getByRole("button", { name: label }));
  }
  expect(await screen.findByText(/At the body skin/i)).toBeVisible();
  expect(screen.getByText(/At the boom joint/i)).toBeVisible();
  expect(screen.getByText(/Frame strength is not calculated/i)).toBeVisible();
});
