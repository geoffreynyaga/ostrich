import { geometryOf, type Body } from "../model/designFields";
import { setupId, type Part } from "../model/equipment";
import { bodyVolume, bodyWettedArea } from "../model/geometry";
import { batteryTravel, bodyRails, clashes } from "../model/packaging";
import { FLYING_WING } from "./fixtures";
import { testStudy } from "./renderDrones";

/** The same section all along a 2 m body of 0.3 m by 0.2 m. */
const tube = (corner: number): Body => ({
  noseX: -0.5,
  length: 2,
  width: 0.3,
  height: 0.2,
  sections: [0, 1].map((at) => ({ at, width: 1, height: 1, corner, rise: 0 })),
});

test("a box and a rounded box match their closed forms", () => {
  const box = tube(0);
  expect(bodyVolume(box)).toBeCloseTo(0.3 * 0.2 * 2, 10);
  expect(bodyWettedArea(box)).toBeCloseTo(1 * 2 + 2 * 0.3 * 0.2, 10);
  const rounded = tube(0.5);
  const radius = 0.05;
  const area = 0.2 * 0.2 + 2 * 0.05 * 0.1 + Math.PI * radius ** 2;
  expect(area).toBeCloseTo(0.057854, 6);
  expect(bodyVolume(rounded)).toBeCloseTo(area * 2, 10);
  expect(bodyWettedArea(rounded)).toBeCloseTo(
    2 * (2 * (0.2 + 0.1) + 2 * Math.PI * radius) + 2 * area,
    10
  );
});

test("a box fits in a second bay behind a narrow waist", () => {
  const { draft } = testStudy({
    ...FLYING_WING,
    layout: "conventional",
    bodyShape: "sections",
    bodyNose: "0.5",
    bodyLength: "1",
    bodyWidth: "0.2",
    bodyHeight: "0.2",
    bodySections:
      "0 100 100 0 0; 45 100 100 0 0; 55 25 25 0 0; 65 100 100 0 0; 100 100 100 0 0",
    cgForwardMm: "-500",
    cgAftMm: "500",
  });
  draft.choices.equipmentSetup = setupId(draft);
  const geometry = geometryOf(draft);
  const nose = geometry.body!.noseX;
  const cube = (
    id: string,
    alongM: number,
    kind: Part["kind"] = "battery"
  ): Part =>
    ({
      id,
      name: id,
      kind,
      group: kind === "battery" ? "Battery" : "Avionics",
      point: [nose + alongM, 0, 0],
      kg: 1,
      provisional: false,
      invalid: false,
      sizeMm: [100, 100, 100],
      propDiameterMm: null,
    }) as Part;
  const rails = bodyRails(geometry.body!, cube("battery", 0.75));
  expect(rails).toHaveLength(2);
  expect(rails[0][0]).toBeCloseTo(nose * 1000 + 50, 3);
  expect(rails[1][1]).toBeCloseTo(nose * 1000 + 950, 3);
  expect(clashes(draft, geometry, [cube("battery", 0.75)])).toEqual([]);
  expect(clashes(draft, geometry, [cube("battery", 0.55)])).toEqual([
    { ids: ["battery"], message: "battery extends outside the body. Move it or enlarge the body." },
  ]);
  const travel = batteryTravel(draft, geometry, [
    [cube("battery", 0.75), cube("fc", 0.2, "computer")],
  ])!;
  expect(travel).toHaveLength(3);
  const rearX = (nose + 0.75) * 1000;
  expect(travel.some(([low, high]) => rearX >= low && rearX <= high)).toBe(
    true
  );
});
