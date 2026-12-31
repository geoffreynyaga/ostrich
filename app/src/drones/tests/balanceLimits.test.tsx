import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { analyzeFlightStability } from "../../compute/flightStability";
import { tauAtChordRatio } from "../../domain/controlEffectiveness";
import { cgRange, cgReading } from "../model/balanceLimits";
import { geometryOf } from "../model/designFields";
import survey from "../model/designs/vtol-survey.json";
import { balance, equipment } from "../model/equipment";
import { evaluate, stallSpeed, type Evaluation } from "../model/evaluate";
import { latticeShape } from "../model/geometry";
import { rotorMargins } from "../model/rotorMargins";
import { selectedAirfoil } from "../model/airfoil";
import type { Draft } from "../model/study";
import { setStudyStore } from "../storage/studyStore";
import { renderDrones, testStudy } from "./renderDrones";

afterEach(() => setStudyStore(null));

const BATTERY = "equipment.battery.x";
const draftOf = (
  design: Record<string, string>,
  changes: Record<string, string> = {}
): Draft =>
  testStudy({ ...design, airfoilDesignation: "4412", ...changes }).draft;

function solved(draft: Draft) {
  const result = evaluate(draft);
  expect(result.status).toBe("ok");
  const geometry = geometryOf(draft);
  const loads = [false, true].map((landing) =>
    equipment(draft, geometry, result as Evaluation, landing)
  );
  const cgMm = loads.map((parts) => balance(parts)![0] * 1000);
  const range = cgRange(draft, geometry, loads[0]);
  const evidence = (id: string) =>
    (result as Evaluation).evidence.find((item) => item.id === id);
  return {
    result: result as Evaluation,
    geometry,
    loads,
    cgMm,
    range,
    evidence,
    reading: cgReading(range, cgMm),
  };
}

test("the limits leave a tenth of the chord aft and the whole elevator at the stall ahead", () => {
  const draft = draftOf(survey);
  const { geometry, range, result } = solved(draft);
  const section = selectedAirfoil(draft).section!.theory;
  const [wing, tail] = [
    geometry.wing!,
    geometry.surfaces.find(({ vertical }) => !vertical)!,
  ];
  const stallSpeedMps = stallSpeed(
    result.takeoffKg,
    geometry.liftingM2!,
    Number(draft.choices.maxLift),
    1.225
  );
  /** The aircraft balanced at `cgMm`, by the separate flight stability solver. */
  const balancedAt = (cgMm: number) =>
    analyzeFlightStability({
      aerodynamics: {
        surfaces: [wing, tail].map((surface) => ({
          id: surface.id,
          label: surface.label,
          role: surface === wing ? ("wing" as const) : ("tail" as const),
          ...latticeShape(surface.stations),
          rootZ: 0,
          incidenceDeg: 0,
          twistDeg: 0,
          zeroLiftAlphaDeg: 0,
        })),
        referenceAreaM2: geometry.liftingM2!,
        referenceSpanM: geometry.spanM!,
        referenceMacM: geometry.mac!.chord,
        airspeedMps: 1.5 * stallSpeedMps,
        altitudeM: 0,
        twistDeg: 0,
        zeroLiftAlphaDeg: section.zeroLiftAlphaDeg,
        cgX: cgMm / 1000,
        cgZ: 0,
      },
      massKg: result.takeoffKg,
      inertia: { rollKgM2: 1, pitchKgM2: 1, yawKgM2: 1, rollYawKgM2: 0 },
      zeroLiftDrag: 0.03,
      elevator: {
        surfaceId: tail.id,
        spanFraction: 1,
        effectiveness: tauAtChordRatio(0.35)!,
        sectionMoment: section.momentCoefficientQuarterChord,
        stallSpeedMps,
        topSpeedMps: 2 * stallSpeedMps,
      },
    });
  // The fins and body seat move the lattice by a few millimetres in height.
  expect(
    balancedAt(range.aftMm!).solution.staticMargin
  ).toBeCloseTo(0.1, 2);
  const [atStall] = balancedAt(range.forwardMm!).elevator!;
  expect(atStall.deflectionDeg).toBeLessThan(-24);
  expect(atStall.deflectionDeg).toBeGreaterThan(-26);
});

test("a balance outside the limits, or a motor without its share, fails the design", () => {
  const inside = solved(draftOf(survey));
  expect(inside.reading.status).toBe("inside");
  expect(inside.evidence("cg")?.finding).toBe("met");
  for (const [battery, side] of [
    ["-150", "forward"],
    ["400", "aft"],
  ]) {
    const past = solved(draftOf(survey, { [BATTERY]: battery }));
    expect(past.reading.label).toContain(`too far ${side}`);
    expect(past.evidence("cg")?.finding).toBe("not-met");
    expect(past.result.comparable).toBe(false);
  }

  const { evidence, result } = solved(
    draftOf(survey, {
      avionicsMass: "2.5",
      "equipment.lift0.x": "60",
      "equipment.lift2.x": "60",
    })
  );
  // Together the motors lift enough. The front pair cannot hold its part.
  expect(evidence("lift-thrust")).toBeDefined();
  expect(evidence("lift-thrust")!.finding).not.toBe("not-met");
  expect(evidence("lift-margin")?.finding).toBe("not-met");
  expect(result.comparable).toBe(false);
});

test("a missing airfoil is named and leaves no forward limit", () => {
  const draft = draftOf(survey, { airfoilDesignation: "" });
  expect(evaluate(draft)).toMatchObject({
    status: "blocked",
    missing: [expect.objectContaining({ id: "airfoilDesignation" })],
  });
  const range = cgRange(draft, geometryOf(draft), []);
  expect(range.forwardMm).toBeNull();
  expect(range.calculated.needs).toEqual([
    { path: "airfoil", label: "Airfoil", need: "airfoil" },
  ]);
});

test("moving the motors and battery as advised evens out their margins", async () => {
  const user = userEvent.setup();
  const study = testStudy(draftOf(survey).choices);
  const { rows } = renderDrones("/equipment", study);
  const before = solved(study.draft);
  expect(before.evidence("lift-margin")?.finding).toBe("warning");
  await user.click(await screen.findByText("Move the motors and battery"));
  await waitFor(() =>
    expect(rows.get(study.id)!.draft.choices[BATTERY]).not.toBe(
      survey[BATTERY]
    )
  );
  const { draft } = rows.get(study.id)!;
  const after = solved(draft);
  expect(after.evidence("lift-margin")?.finding).toBe("met");
  expect(after.cgMm[0]).toBeCloseTo(after.range.target!.mm, 0);
  const margins = rotorMargins(draft, after.loads)!.map(({ margin }) => margin);
  expect(Math.max(...margins) - Math.min(...margins)).toBeLessThan(0.1);
});
