import { cadAssembly } from "../model/cad";
import {
  breaksOf,
  designFields,
  geometryOf,
  WING_BREAKS,
} from "../model/designFields";
import { DESIGNS } from "../model/designs";
import { equipment } from "../model/equipment";
import { writeChoices } from "../model/fields";
import { bendsOf, panelTiltsDeg } from "../model/geometry";
import { missionConflicts } from "../model/requirements";
import { startsOf } from "../model/starts";
import { solveLattice } from "../model/vortexLattice";
import { sparTubes } from "../model/wingBuild";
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

test("four panels on one straight line are the wing without breaks", () => {
  const plain = geometryOf(testStudy(choices).draft);
  const cut = geometryOf(draftOf());
  expect(cut.wing!.stations).toHaveLength(5);
  expect(cut.areaM2).toBeCloseTo(plain.areaM2!, 9);
  expect(cut.mac!.chord).toBeCloseTo(plain.mac!.chord, 9);
  expect(cut.wettedM2).toBeCloseTo(plain.wettedM2!, 9);
  expect(
    solveLattice({ ...cut, surfaces: [] })!.liftSlope /
      solveLattice({ ...plain, surfaces: [] })!.liftSlope
  ).toBeCloseTo(1, 2);
});

test("each panel has its own dihedral, and a blank one follows the last", () => {
  const { stations } = geometryOf(
    draftOf({ dihedral: "2", outerDihedral: "-5", panel4Dihedral: "30" })
  ).wing!;
  expect(panelTiltsDeg(stations)).toEqual(
    [2, -5, -5, 30].map((angle) => expect.closeTo(angle, 9))
  );
  expect(bendsOf(stations)).toHaveLength(2);
});

test("the outline decides which breaks are asked for", () => {
  const asked = (changes: Record<string, string>) => {
    const draft = draftOf(changes);
    const fields = designFields(draft);
    return [
      breaksOf(draft).length,
      WING_BREAKS.filter(({ share }) => fields.includes(share)).length,
    ];
  };
  expect(asked({ outline: "straight" })).toEqual([0, 0]);
  expect(asked({ outline: "cranked" })).toEqual([1, 1]);
  expect(asked({ outline: "three" })).toEqual([2, 2]);
  expect(asked({})).toEqual([3, 3]);
  expect(asked({ layout: "bwb" })).toEqual([1, 1]);
  expect(asked({ layout: "bwb", blendedOutline: "three" })).toEqual([2, 2]);
});

test("breaks out of order draw no wing and say why", () => {
  const draft = draftOf({ break2Share: "20" });
  expect(geometryOf(draft).wing).toBeNull();
  expect(missionConflicts(draft)).toEqual([
    { step: "design", message: expect.stringContaining("farther out") },
  ]);
  expect(missionConflicts(draftOf())).toEqual([]);
});

test.each([
  ["conventional", { outline: "three" }],
  ["conventional", { outline: "four" }],
  ["bwb", { blendedOutline: "four" }],
])("a new %s wing with more panels starts complete", (layout, outline) => {
  const { preview, byId } = startsOf(
    testStudy({ launch: "hand", layout, payloadMass: "0.5", ...outline }).draft
  );
  const { wing } = geometryOf(preview);
  expect(wing!.stations).toHaveLength(breaksOf(preview).length + 2);
  const ys = wing!.stations.map(({ y }) => y);
  const chords = wing!.stations.map(({ chord }) => chord);
  expect(ys).toEqual([...ys].sort((a, b) => a - b));
  expect(chords).toEqual([...chords].sort((a, b) => b - a));
  expect(byId.get("break2Share")).toBeDefined();
});

test("a spar bent at every break is exported in named pieces", () => {
  const draft = draftOf({
    dihedral: "0",
    outerDihedral: "5",
    panel3Dihedral: "10",
    panel4Dihedral: "20",
  });
  const geometry = geometryOf(draft);
  const parts = equipment(draft, geometry, null);
  const names = sparTubes(geometry, parts, 10).map(({ name }) => name);
  expect(new Set(names).size).toBe(names.length);
  expect(names.length).toBeGreaterThanOrEqual(8);
  expect(names.join()).not.toContain("undefined");
  const { bodies } = cadAssembly({ draft, geometry, parts, issues: [] });
  expect(bodies.length).toBeGreaterThan(0);
});
