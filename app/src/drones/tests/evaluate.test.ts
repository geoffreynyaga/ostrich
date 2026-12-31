import { evaluate, type Evaluation } from "../model/evaluate";
import { geometryOf } from "../model/designFields";
import { FLYING_WING } from "./fixtures";
import { testStudy } from "./renderDrones";

const run = (changes: Record<string, string> = {}) =>
  evaluate(testStudy({ ...FLYING_WING, mount: "belly", ...changes }).draft);
const solved = (changes: Record<string, string> = {}): Evaluation => {
  const result = run(changes);
  if (result.status !== "ok") throw new Error(result.status);
  return result;
};
const finding = (result: Evaluation, id: string) =>
  result.evidence.find((item) => item.id === id)?.finding;

test("the mass matches a separate bisection of the same balance", () => {
  // Closed form for power: level drag is a + b·m², so energy is quadratic in m.
  const rho = 1.225 * (1 - (0.0065 * 100) / 288.15) ** 4.2559;
  const qs = 0.5 * rho * 400 * 2;
  const { wettedM2 } = geometryOf(testStudy(FLYING_WING).draft);
  const cd0 = (0.005 * wettedM2!) / 2;
  const k = 1 / (Math.PI * 8 * 0.8);
  const level = (m: number) =>
    ((qs * cd0 + (k * (m * 9.80665) ** 2) / qs) * 20) / 0.8;
  const hours = 60 / 72;
  const climb = 100 / 2 / 3600;
  const need = (m: number) =>
    level(m) * (hours + climb) +
    ((m * 9.80665 * 2) / 0.8) * climb +
    level(m - 5) * hours +
    20 * (2 * hours + climb);
  const gap = (m: number) => m * 0.6 - 6 - need(m) / (200 * 0.8 * 0.8);
  let low = 10;
  let high = 30;
  for (let step = 0; step < 60; step += 1) {
    const middle = (low + high) / 2;
    if (gap(middle) < 0) low = middle;
    else high = middle;
  }
  expect(solved().loadedKg / low).toBeCloseTo(1, 4);
});

test("failed, unknown and unsolvable stay apart", () => {
  expect(solved().comparable).toBe(true);
  expect(finding(solved(), "balance")).toBe("not-checked");

  const slow = solved({ launchSpeed: "20" });
  expect(finding(slow, "launch-speed")).toBe("not-met");
  expect(slow.comparable).toBe(false);

  expect(run({ outboundKm: "900", returnKm: "900" }).status).toBe("failed");
  expect(run({ maxLift: "" }).status).toBe("blocked");

  // Hover to wing-borne flight has no method, so it holds back a comparison.
  const vtol = solved({ launch: "vtol", lift: "tilt", landing: "vertical" });
  expect(finding(vtol, "vertical-flight")).toBe("not-checked");
  expect(vtol.evidence.some((item) => item.finding === "not-met")).toBe(false);
  expect(vtol.comparable).toBe(false);

  // The root is 500 mm long and 60 mm deep.
  const inside = { mount: "internal" };
  expect(finding(solved(inside), "payload-fit")).toBe("not-met");
  expect(
    finding(solved({ ...inside, payloadHeight: "40" }), "payload-fit")
  ).toBe("met");
});
