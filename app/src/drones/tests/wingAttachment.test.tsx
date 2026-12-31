import { expect, test } from "vitest";

import { cadAssembly } from "../model/cad";
import { cadStep } from "../model/cadStep";
import { geometryOf } from "../model/designFields";
import { DESIGNS } from "../model/designs";
import { equipment } from "../model/equipment";
import { evaluate } from "../model/evaluate";
import { outlinesOf, partFaces, SMOOTH } from "../model/mesh";
import { clashes } from "../model/packaging";
import { exportStudy, readStudyFile } from "../model/revisions";
import { readRibs, ribFaces, ribPlaces, type Ribs } from "../model/ribs";
import { readSpar, sparLine } from "../model/spar";
import { confirmStarts, openStarts, startsOf } from "../model/starts";
import { createStudy } from "../model/study";
import { sparTubes } from "../model/wingBuild";
import { changeWing } from "../model/wingChange";
import { BOOM_MOUNT, WING_PARTS } from "../model/wingFields";
import { skinHalfWidth } from "../model/wingRoot";

const vtolDesign = DESIGNS.find(({ id }) => id === "vtol-survey")!;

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

test("an older saved study without wing joint entries still opens and calculates once confirmed", async () => {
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

  const confirmed = confirmStarts(
    imported.draft,
    openStarts(imported.draft, starts)
  );
  expect(evaluate(confirmed).status).toBe("ok");
});
