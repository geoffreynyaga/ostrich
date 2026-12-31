import {
  boomChecks,
  boomNeeds,
  readBoom,
  suggestBooms,
} from "../model/boom";
import { geometryOf } from "../model/designFields";
import { DESIGNS } from "../model/designs";
import { equipment } from "../model/equipment";
import { rotorArms } from "../model/hover";
import {
  bendingMpa,
  stiffnessNm2,
  TUBE_MATERIALS,
  tubeKg,
} from "../model/tube";
import { testStudy } from "./renderDrones";

const [carbon] = TUBE_MATERIALS;

// Keane et al., Small Unmanned Fixed-wing Aircraft Design: a 25 mm tube with a
// 20 mm hole carries 4 g on 15 kg over 3 m (section 14.2), and two weighed tubes
// (Table 15.1).
test("a tube bends and weighs what the book publishes", () => {
  const spar = { outerMm: 25, wallMm: 2.5, material: carbon };
  const load = 196.2;
  expect(bendingMpa(spar, (load * 1.5 ** 2) / 2)).toBeCloseTo(243.7, 0);
  expect((load * 1.5 ** 4) / (8 * stiffnessNm2(spar))).toBeCloseTo(0.1567, 3);
  const small = { outerMm: 21.8, wallMm: 1.4, material: carbon };
  const large = { outerMm: 31.3, wallMm: 1.4, material: carbon };
  expect(Math.abs(tubeKg(small, 0.95) / 0.147 - 1)).toBeLessThan(0.1);
  expect(Math.abs(tubeKg(large, 1.4) / 0.306 - 1)).toBeLessThan(0.1);
});

const survey = DESIGNS.find(({ id }) => id === "vtol-survey")!;
const surveyParts = (changes: Record<string, string> = {}) => {
  const { draft } = testStudy({ ...survey.choices, ...changes });
  const geometry = geometryOf(draft);
  const { wing, thickness } = geometry;
  return {
    draft,
    wing: wing!,
    thickness: thickness!,
    parts: equipment(draft, geometry, null),
  };
};

// By hand: 4.215 kg on a 251.46 mm arm is 41.335 N and 10.394 N·m. A 25 mm tube
// with a 22.2 mm hole has I = 7251.7 mm⁴, so 17.92 MPa and 0.4315 mm, against
// 570 ÷ 1.5 MPa and 251.46 ÷ 150 mm.
test("the survey aircraft's boom passes and movement decides", () => {
  const { draft, parts, wing } = surveyParts();
  const boom = readBoom(draft);
  if (boom.status !== "ok") throw new Error("The example has a boom.");
  const check = boomChecks(boom.tube, rotorArms(parts, wing), parts);
  expect(check.stressMpa).toBeCloseTo(17.92, 1);
  expect(check.movesMm).toBeCloseTo(0.4315, 3);
  expect(check.used.strength).toBeCloseTo((17.92 * 1.5) / 570, 3);
  expect(check.used.movement).toBeCloseTo(0.4315 / 1.6764, 2);
  expect(check).toMatchObject({ passes: true, decides: "movement" });
});

test("a boom is suggested only for confirmed motors that stand clear of the wing", () => {
  const { draft, parts, wing, thickness } = surveyParts();
  expect(boomNeeds(parts, wing, thickness)).toEqual([]);
  expect(suggestBooms(parts, wing, thickness)).not.toEqual([]);

  const waiting = { ...draft, provisional: ["equipment.lift3.y"] };
  const unplaced = equipment(waiting, geometryOf(waiting), null);
  expect(boomNeeds(unplaced, wing, thickness)).toEqual([
    "the positions of those motors",
  ]);
  expect(suggestBooms(unplaced, wing, thickness)).toEqual([]);

  const over = surveyParts({
    "equipment.lift0.x": "10",
    "equipment.lift1.x": "300",
    "equipment.lift2.x": "10",
    "equipment.lift3.x": "300",
  }).parts;
  expect(boomNeeds(over, wing, thickness)).toEqual([
    "lift motors that stand clear of the wing",
  ]);
  expect(suggestBooms(over, wing, thickness)).toEqual([]);
});
