import { geometryOf } from "../model/designFields";
import { HARDWARE } from "../model/hardware";
import { resizeWing } from "../model/resize";
import { startsOf } from "../model/starts";
import { testStudy } from "./renderDrones";

/** A wing far larger than its mission, with nothing else entered. */
const HUGE = {
  layout: "conventional",
  launch: "wheels",
  outline: "straight",
  span: "34.4",
  rootChord: "5",
  tipChord: "4",
  "equipment.battery.x": "4000",
  cgAftMm: "1000",
};

test("resizing keeps the wing shape and fits the rest to the new wing", () => {
  const { draft } = testStudy(HUGE);
  const before = geometryOf(startsOf(draft).preview);
  const next = resizeWing(draft, startsOf(draft), 5);
  const after = geometryOf(startsOf(next).preview);
  expect(next.choices.span).toBe("5");
  expect(after.aspectRatio).toBeCloseTo(before.aspectRatio!, 2);
  expect(next.choices["equipment.battery.x"]).toBeUndefined();
  expect(Number(next.choices.cgAftMm)).toBeCloseTo((1000 * 5) / 34.4, 2);
  expect(after.body!.length).toBeGreaterThan(2);
  expect(after.body!.length).toBeLessThan(5);
  for (const tail of after.surfaces) {
    const across = tail.stations.at(-1)!.y * (tail.vertical ? 1 : 2);
    expect(across).toBeLessThan(2.5);
  }
});

test("a locked entry stays, and an estimated chord stays provisional", () => {
  const { draft } = testStudy({
    layout: "conventional",
    span: "10",
    bodyLength: "3",
  });
  const next = resizeWing(
    { ...draft, locked: ["bodyLength"] },
    startsOf(draft),
    5
  );
  expect(next.choices.bodyLength).toBe("3");
  expect(next.provisional).toEqual(
    expect.arrayContaining(["rootChord", "tipChord"])
  );
  expect(next.provisional).not.toContain("span");
});

test("each power system matches its pack, controller and bench test", () => {
  expect(new Set(HARDWARE.map(({ id }) => id)).size).toBe(HARDWARE.length);
  for (const { motor, esc, battery } of HARDWARE) {
    expect(motor.testA).toBeLessThanOrEqual(esc.maxA);
    expect(motor.testV).toBeLessThanOrEqual(battery.volts);
    expect(motor.testA).toBeLessThanOrEqual(battery.pulseA ?? battery.maxA);
  }
});
