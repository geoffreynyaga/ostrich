import {
  boomChecks,
  boomEntries,
  boomLoad,
  boomNeeds,
  readBoom,
  suggestBooms,
  wingDepthMm,
} from "../model/boom";
import { geometryOf } from "../model/designFields";
import { DESIGNS } from "../model/designs";
import { equipment, type Part } from "../model/equipment";
import { writeChoices } from "../model/fields";
import { rotorArms, type RotorArm } from "../model/hover";
import {
  bendingMpa,
  endLoad,
  stiffnessNm2,
  TUBE_MATERIALS,
  tubeKg,
} from "../model/tube";
import { sizeLabel, SOLD_TUBES } from "../model/tubeCatalogue";
import { testStudy } from "./renderDrones";

const [carbon, aluminium] = TUBE_MATERIALS;

// Keane et al., Small Unmanned Fixed-wing Aircraft Design, section 14.2: a
// 25 mm tube with a 20 mm hole carries 4 g on 15 kg, spread over 3 m.
test("the tube matches the published wing spar", () => {
  const spar = { outerMm: 25, wallMm: 2.5, material: carbon };
  const load = 196.2;
  expect(bendingMpa(spar, (load * 1.5 ** 2) / 2)).toBeCloseTo(243.7, 0);
  expect((load * 1.5 ** 4) / (8 * stiffnessNm2(spar))).toBeCloseTo(0.1567, 3);
});

// Table 15.1 of the same book weighs both of these tubes.
test.each([
  [21.8, 19, 0.95, 0.147],
  [31.3, 28.5, 1.4, 0.306],
])(
  "a %s/%s mm carbon tube weighs what was measured",
  (outerMm, inside, lengthM, kg) => {
    const tube = { outerMm, wallMm: (outerMm - inside) / 2, material: carbon };
    expect(Math.abs(tubeKg(tube, lengthM) / kg - 1)).toBeLessThan(0.1);
  }
);

test("a wider tube of the same mass moves less", () => {
  const thick = { outerMm: 20, wallMm: 2, material: aluminium };
  const wide = { outerMm: 38, wallMm: 1, material: aluminium };
  expect(tubeKg(wide, 1)).toBeLessThan(1.05 * tubeKg(thick, 1));
  expect(endLoad(wide, 40, 0.3).movesMm).toBeLessThan(
    endLoad(thick, 40, 0.3).movesMm / 3
  );
});

test("the motor that bends its boom the most sets the load", () => {
  const at = (id: string, x: number, y: number) =>
    ({ id, kind: "lift", benchKg: 1.5, point: [x, y, 0] }) as Part;
  const parts = [
    at("lift0", -0.25, -0.5),
    at("lift1", 0.55, -0.5),
    at("lift2", -0.25, 0.5),
    at("lift3", 0.55, 0.5),
  ];
  const arms = [0.25, 0.3].map(
    (armM, i) => ({ id: `lift${i}`, armM }) as RotorArm
  );
  const tube = { outerMm: 25, wallMm: 1.4, material: carbon };
  const load = boomLoad(tube, arms, parts);
  expect(load.momentNm).toBeCloseTo(1.5 * 9.80665 * 0.3, 2);
  const [front, ...others] = parts;
  const uneven = boomLoad(tube, arms, [{ ...front, benchKg: 4 }, ...others]);
  expect(uneven.momentNm).toBeCloseTo(4 * 9.80665 * 0.25, 2);
  expect(load.kg).toBeCloseTo(tubeKg(tube, 1.6), 10);
});

test("an unsettled or impossible tube gives no size", () => {
  const { draft } = testStudy({
    boomMaterial: "carbon",
    boomOuter: "22",
    boomWall: "1.4",
  });
  expect(readBoom(draft).status).toBe("ok");
  expect(readBoom({ ...draft, provisional: ["boomWall"] }).status).toBe("open");
  expect(readBoom(writeChoices(draft, { boomWall: "" })).status).toBe("open");
  expect(readBoom(writeChoices(draft, { boomWall: "12" })).status).toBe(
    "invalid"
  );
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
const labels = ({ parts, wing, thickness }: ReturnType<typeof surveyParts>) =>
  suggestBooms(parts, wing, thickness).map(({ tube }) => sizeLabel(tube));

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

test("each limit is judged on the motor that uses most of it", () => {
  const { draft, parts, wing } = surveyParts();
  const boom = readBoom(draft);
  if (boom.status !== "ok") throw new Error("The example has a boom.");
  const lifts = parts.map((part) => ({
    ...part,
    benchKg: part.id === "lift0" ? 4 : 2.9,
  }));
  const arms = rotorArms(parts, wing).map((arm) => ({
    ...arm,
    armM: arm.id === "lift0" ? 0.25 : 0.33,
  }));
  const check = boomChecks(boom.tube, arms, lifts);
  expect(check.armM).toBe(0.25);
  expect(check.allowedMm).toBeCloseTo(330 / 150, 6);
  expect(check.movesMm).toBeCloseTo(
    endLoad(boom.tube, 2.9 * 9.80665, 0.33).movesMm,
    4
  );
});

test("the survey aircraft gets the lightest tube that passes, then others", () => {
  expect(labels(surveyParts())).toEqual([
    "20.6 × 0.76 mm (0.81 × 0.03 in)",
    "18 × 1 mm (0.71 × 0.039 in)",
    "23.7 × 0.76 mm (0.94 × 0.03 in)",
    "25.4 × 0.89 mm (1 × 0.035 in)",
  ]);
  const { parts, wing, thickness } = surveyParts();
  const [best, metric] = suggestBooms(parts, wing, thickness);
  expect(metric.shops.map(({ supplier }) => supplier)).toEqual([
    "Easy Composites",
    "3DXR",
  ]);
  const arms = rotorArms(parts, wing);
  for (const tube of SOLD_TUBES)
    if (tubeKg(tube, 1) < tubeKg(best.tube, 1))
      expect(boomChecks(tube, arms, parts).passes).toBe(false);
});

test("a heavier motor or a longer arm never gives a weaker tube", () => {
  const { parts, wing, thickness } = surveyParts();
  const at = (benchKg: number, further: number) =>
    parts.map((part) =>
      part.kind === "lift"
        ? {
            ...part,
            benchKg,
            point: [
              part.point[0] + (part.point[0] < 0 ? -further : further),
              part.point[1],
              part.point[2],
            ] as Part["point"],
          }
        : part
    );
  const thrusts = [1, 2, 4, 6, 9, 13, 20, 30, 40];
  const reaches = [0, 0.05, 0.1, 0.2, 0.3];
  let sized = 0;
  const grows = (steps: Part[][]) => {
    let last = 0;
    steps.forEach((step, i) => {
      const [best] = suggestBooms(step, wing, thickness);
      if (!best) {
        last = Infinity;
        return;
      }
      sized++;
      const kg = tubeKg(best.tube, 1);
      expect(kg).toBeGreaterThanOrEqual(last);
      last = kg;
      for (const easier of steps.slice(0, i))
        expect(
          boomChecks(best.tube, rotorArms(easier, wing), easier).passes
        ).toBe(true);
    });
  };
  for (const reach of reaches) grows(thrusts.map((kg) => at(kg, reach)));
  for (const kg of thrusts) grows(reaches.map((reach) => at(kg, reach)));
  expect(sized).toBeGreaterThan(60);
});

test.each([
  [{ liftSystemId: "" }, "the motors that lift"],
  [{ "equipment.lift1.x": "" }, "the positions of those motors"],
  [{ span: "" }, "the wing dimensions"],
  [{ thickness: "" }, "the wing section thickness"],
])("%o missing gives no suggestion", (changes, need) => {
  const { draft } = testStudy({ ...survey.choices, ...changes });
  const { wing, thickness } = geometryOf(draft);
  const { parts } = surveyParts("span" in changes ? {} : changes);
  expect(boomNeeds(parts, wing, thickness)).toContain(need);
  expect(suggestBooms(parts, wing, thickness)).toEqual([]);
});

test("a boom longer than the pieces a shop sells is not offered there", () => {
  const { parts, wing, thickness } = surveyParts({
    "equipment.lift0.x": "-351.46",
    "equipment.lift1.x": "679.06",
    "equipment.lift2.x": "-351.46",
    "equipment.lift3.x": "679.06",
  });
  const shops = suggestBooms(parts, wing, thickness).flatMap((o) => o.shops);
  expect(shops.length).toBeGreaterThan(0);
  expect(shops.map(({ supplier }) => supplier)).not.toContain("3DXR");
});

test("an unconfirmed motor position gives no suggestion", () => {
  const { draft, wing, thickness } = surveyParts();
  const waiting = { ...draft, provisional: ["equipment.lift3.y"] };
  const parts = equipment(waiting, geometryOf(waiting), null);
  expect(suggestBooms(parts, wing, thickness)).toEqual([]);
});

test("motors over the wing give no suggestion", () => {
  const { parts, wing, thickness } = surveyParts({
    "equipment.lift0.x": "10",
    "equipment.lift1.x": "300",
    "equipment.lift2.x": "10",
    "equipment.lift3.x": "300",
  });
  expect(boomNeeds(parts, wing, thickness)).toHaveLength(1);
  expect(suggestBooms(parts, wing, thickness)).toEqual([]);
});

test("a chosen tube fills entries that read back as the same tube", () => {
  const { draft, parts, wing, thickness } = surveyParts();
  const [{ tube }] = suggestBooms(parts, wing, thickness);
  const boom = readBoom(writeChoices(draft, boomEntries(tube)));
  if (boom.status !== "ok") throw new Error("The entries should be settled.");
  expect(boom.tube.outerMm).toBeCloseTo(tube.outerMm, 3);
  expect(boom.tube.wallMm).toBeCloseTo(tube.wallMm, 3);
  expect(boom.tube.material).toBe(tube.material);
});

test("the wing depth at a boom is the section thickness there", () => {
  const { parts, wing, thickness } = surveyParts({ tipChord: "0.1638" });
  const share = 0.32646 / (2.9483 / 2);
  expect(wingDepthMm(parts, wing, thickness)).toBeCloseTo(
    0.15 * 327.6 * (1 - share / 2),
    2
  );
});

// Weight in a foot of tube, from each Aircraft Spruce part page.
test.each([
  ["36200", 0.1288],
  ["36610", 0.1754],
  ["37400", 0.2907],
])("aluminium part 03-%s weighs what the shop states", (part, lbPerFoot) => {
  const tube = SOLD_TUBES.find(({ source }) => source.includes(part))!;
  const kg = lbPerFoot * 0.45359237;
  expect(Math.abs(tubeKg(tube, 0.3048) / kg - 1)).toBeLessThan(0.03);
});
