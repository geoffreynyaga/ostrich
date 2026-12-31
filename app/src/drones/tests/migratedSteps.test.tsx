import { screen } from "@testing-library/react";

import { constraintAnalysis } from "../model/constraints";
import { controlAnalysis } from "../model/controls";
import { droneCostSummary } from "../model/cost";
import { geometryOf } from "../model/designFields";
import { dragBuildup } from "../model/dragBuildup";
import { flightEnvelope } from "../model/envelope";
import { evaluate } from "../model/evaluate";
import { confirmStarts, openStarts, startsOf } from "../model/starts";
import { setStudyStore } from "../storage/studyStore";
import { FLYING_WING } from "./fixtures";
import { renderDrones, testStudy } from "./renderDrones";

afterEach(() => setStudyStore(null));

const solved = <Result extends { status: string }>(result: Result) => {
  if (result.status !== "ok") throw new Error(JSON.stringify(result));
  return result as Extract<Result, { status: "ok" }>;
};
/** Largest share by which two figures may differ. */
const near = (actual: number, expected: number, share: number) =>
  expect(Math.abs(actual / expected - 1)).toBeLessThan(share);
const G = 9.80665;

test("wing drag follows flat-plate friction, a form factor and the wetted area", () => {
  const result = solved(dragBuildup(testStudy(FLYING_WING).draft));
  // ISA at 100 m, 20 m/s and a 0.5 m chord. A quarter of the flow is laminar.
  const re = (1.2133 * 20 * 0.5) / 1.786e-5;
  const friction =
    0.25 * (1.328 / Math.sqrt(re)) + (0.75 * 0.455) / Math.log10(re) ** 2.58;
  // Raymer Eqs. 12.30 and 7.11, for 12% thickness with its peak at 28% chord.
  const form = 1 + (0.6 / 0.28) * 0.12 + 100 * 0.12 ** 4;
  const wettedShare = 1.977 + 0.52 * 0.12;
  near(result.totalCd0, 1.05 * friction * form * wettedShare, 0.01);
  expect(result.items.map(({ id }) => id)).toEqual(["wing"]);
});

test("the flight envelope holds the Pratt gust loads and manoeuvre speed", () => {
  const { draft } = testStudy(FLYING_WING);
  const env = solved(flightEnvelope(draft));
  const weightPerM2 = (solved(evaluate(draft)).takeoffKg * G) / 2;
  const stall = Math.sqrt((2 * weightPerM2) / (1.225 * 1.2));
  near(env.vaKmh, 3.6 * stall * Math.sqrt(4.1), 1e-3);

  // Helmbold's lift slope for an aspect ratio of 8 stands in for the lattice.
  const slope = (2 * Math.PI * 8) / (2 + Math.sqrt(8 ** 2 + 4));
  const mu = (2 * weightPerM2) / (1.225 * G * 0.5 * slope);
  const alleviation = (0.88 * mu) / (5.3 + mu);
  const gust = (ude: number, speed: number) =>
    1 + (alleviation * 1.225 * ude * speed * slope) / (2 * weightPerM2);
  near(env.nGustVcPos, gust(15.24, 20), 0.04);
  near(env.nGustVdPos, gust(7.62, 26.5), 0.04);
  expect(env.governingLimitG).toBe(env.nGustVcPos);
  expect(env.ultimateLoadFactor).toBeCloseTo(1.5 * env.nGustVcPos, 8);
});

test("constraint powers follow from the drag at cruise and at the best climb", () => {
  const { draft } = testStudy(FLYING_WING);
  const analysis = solved(constraintAnalysis(draft));
  const loading = solved(evaluate(draft)).takeoffKg / 2;
  expect(analysis.currentWingLoadingKgM2).toBeCloseTo(loading, 8);

  const cd0 = 0.005 * (1.977 + 0.52 * 0.12);
  const k = 1 / (Math.PI * 8 * 0.8);
  const power = (speed: number, rho: number, climb: number) => {
    const lift = (2 * loading * G) / (rho * speed ** 2);
    const dragToLift = (cd0 + k * lift ** 2) / lift;
    return (G * (dragToLift * speed + climb)) / 0.8;
  };
  // Least power to stay level is where the lift drag is three times the rest.
  const slow = Math.sqrt(
    (2 * loading * G) / (1.225 * Math.sqrt((3 * cd0) / k))
  );
  near(analysis.requiredAtDesign.cruiseWPerKg, power(20, 1.2133, 0), 0.01);
  near(analysis.requiredAtDesign.climbWPerKg, power(slow, 1.225, 2), 0.01);

  const swept = analysis.points.map((point) => point.wingLoadingKgM2);
  expect(Math.min(...swept)).toBeLessThan(loading);
  expect(Math.max(...swept)).toBeGreaterThan(loading);
  expect(Math.max(...swept)).toBeGreaterThan(analysis.stallLimitKgM2);
});

test("elevons roll the wing as strip theory predicts", () => {
  const { draft } = testStudy(FLYING_WING);
  const controls = solved(controlAnalysis(draft));
  const massKg = solved(evaluate(draft)).takeoffKg;
  const speed = 1.2 * Math.sqrt((2 * massKg * G) / (1.225 * 2 * 1.2));
  // A quarter-chord flap has 0.53 of the wing's lift slope, Sadraey Fig. 12.12.
  // On a plain rectangle the slope cancels out of moment over damping.
  // Default elevon span is 62.5% to 94% of half-span (midpoints of Sadraey §12.3).
  const moment = (0.53 * (0.94 ** 2 - 0.625 ** 2)) / 4;
  const deflection = (20 * Math.PI) / 180;
  const rate = (moment * deflection * 6 * 2 * speed) / 4;
  near(controls.steadyRollRateDegS, (rate * 180) / Math.PI, 0.01);
  // The roll takes 0.99 s at that rate and about 0.04 s to build up.
  expect(controls.timeTo45DegS).toBeCloseTo(1.03, 2);
  // The aerodynamic centre of an unswept wing is near a quarter of its chord.
  expect(Math.abs(controls.neutralPointMm - 125)).toBeLessThan(5);
});

test("a canard shares its weight over both surfaces in every check", () => {
  const { draft: open } = testStudy({
    launch: "catapult",
    landing: "net",
    role: "delivery",
    profile: "return",
    layout: "canard",
  });
  const draft = confirmStarts(open, openStarts(open, startsOf(open)));
  const flight = evaluate(draft);
  const envelope = flightEnvelope(draft);
  const constraints = constraintAnalysis(draft);
  const drag = dragBuildup(draft);
  if (
    flight.status !== "ok" ||
    envelope.status !== "ok" ||
    constraints.status !== "ok" ||
    drag.status !== "ok"
  )
    throw new Error("The canard did not start from a complete design.");
  const { areaM2, liftingM2 } = geometryOf(draft);
  const loading = flight.takeoffKg / liftingM2!;

  expect(liftingM2!).toBeGreaterThan(areaM2!);
  expect(envelope.vsKmh).toBeCloseTo(flight.stallKmh, 1);
  expect(envelope.wingLoadingKgM2).toBeCloseTo(loading, 8);
  expect(constraints.currentWingLoadingKgM2).toBeCloseTo(loading, 8);
  expect(constraints.stallSatisfied).toBe(true);
  expect(drag.wingAreaM2).toBeCloseTo(liftingM2!, 8);
});

test("operating cost spreads the battery over its cycles, hours and distance", () => {
  const { draft } = testStudy({
    ...FLYING_WING,
    costAirframeUsd: "1200",
    costPropulsionUsd: "600",
    costAvionicsUsd: "800",
    costBatteryUsd: "400",
    costBatteryCycles: "200",
    costMaintenanceUsdHr: "15",
  });
  const cost = droneCostSummary(draft);
  expect(cost.flyawayUsd).toBe(3000);
  // 120 km at 72 km/h, after a 50 s climb to 100 m. The battery costs 2 a flight.
  const hours = 120 / 72 + 50 / 3600;
  expect(cost.operatingPerHourUsd).toBeCloseTo(15 + 2 / hours, 6);
  expect(cost.operatingPerKmUsd).toBeCloseTo((15 * hours + 2) / 120, 6);
});

test("new vertical steps render cleanly in the drone workspace", async () => {
  const study = testStudy(FLYING_WING);

  renderDrones("/drag", study);
  expect(
    await screen.findByText("Drag without lift, by component")
  ).toBeVisible();

  renderDrones("/envelope", study);
  expect(
    await screen.findByRole("img", { name: /^Load factor against airspeed/ })
  ).toBeVisible();

  renderDrones("/constraints", study);
  expect(
    await screen.findByRole("img", {
      name: /^Power needed against wing loading/,
    })
  ).toBeVisible();

  renderDrones("/controls", study);
  expect(
    await screen.findByText("Roll, longitudinal trim, and tail volumes")
  ).toBeVisible();

  renderDrones("/cost", study);
  expect(
    await screen.findByText(/^Enter part quotes to add up the unit cost/)
  ).toBeVisible();
});
