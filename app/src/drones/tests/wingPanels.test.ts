import { cadAssembly } from "../model/cad";
import { geometryOf } from "../model/designFields";
import { DESIGNS } from "../model/designs";
import { equipment } from "../model/equipment";
import { writeChoices } from "../model/fields";
import { missionConflicts } from "../model/requirements";
import { testStudy } from "./renderDrones";

const { choices } = DESIGNS.find(({ id }) => id === "vtol-survey")!;
const root = Number(choices.rootChord);
const tip = Number(choices.tipChord);
const onTaper = (share: number) => String(root + (tip - root) * share);

/** The survey design cut into four panels on the straight edges it had. */
const FOUR = {
  outline: "four",
  breakShare: "25",
  breakChord: onTaper(0.25),
  outerSweep: choices.sweep,
  break2Share: "50",
  break2Chord: onTaper(0.5),
  panel3Sweep: choices.sweep,
  break3Share: "75",
  break3Chord: onTaper(0.75),
  panel4Sweep: choices.sweep,
};
const draftOf = (changes: Record<string, string> = {}) =>
  writeChoices(testStudy(choices).draft, { ...FOUR, ...changes });

test("breaks out of order draw no wing and say why", () => {
  const draft = draftOf({ break2Share: "20" });
  expect(geometryOf(draft).wing).toBeNull();
  expect(missionConflicts(draft)).toEqual([
    { step: "design", message: expect.stringContaining("farther out") },
  ]);
  expect(missionConflicts(draftOf())).toEqual([]);
});

test("a spar leaves in one named tube for each length between bends and boom joints", () => {
  const draft = draftOf({
    dihedral: "0",
    outerDihedral: "5",
    panel3Dihedral: "10",
    panel4Dihedral: "20",
  });
  const geometry = geometryOf(draft);
  const parts = equipment(draft, geometry, null);
  const { bodies, checks } = cadAssembly({ draft, geometry, parts, issues: [] });
  // The bends at 25, 50 and 75% of the half span and the boom cut it in five.
  const pieces = ["Inner", "Middle", "Middle", "Middle", "Outer"].map(
    (place, i) => `${place} wing spar${place === "Middle" ? ` ${i}` : ""}`
  );
  const spars = bodies.filter(({ name }) => /wing spar/i.test(name));
  expect(spars.map(({ name }) => name).sort()).toEqual(
    pieces.flatMap((name) => [`${name}, left`, `${name}, right`]).sort()
  );
  const right = spars.filter(({ name }) => name.endsWith("right"));
  const lengthOut = right.reduce((sum, { tube }) => sum + tube!.along[1], 0);
  // Less the 75 mm to the body skin and the room for the boom joint.
  expect(lengthOut).toBeGreaterThan(500 * geometry.spanM! * 0.9);
  expect(lengthOut).toBeLessThan(500 * geometry.spanM! - 75);
  expect(checks.join()).toContain("The wing spar bends");
});
