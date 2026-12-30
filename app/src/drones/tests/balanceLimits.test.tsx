import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { analyzeFlightStability } from "../../compute/flightStability";
import { tauAtChordRatio } from "../../domain/controlEffectiveness";
import { balanceCheck } from "../model/balanceCheck";
import {
  calculatedLimits,
  cgRange,
  cgReading,
  CG_TARGET,
} from "../model/balanceLimits";
import { geometryOf } from "../model/designFields";
import handLaunched from "../model/designs/hand-launched-survey.json";
import tailSitter from "../model/designs/tail-sitter-inspection.json";
import survey from "../model/designs/vtol-survey.json";
import { balance, equipment } from "../model/equipment";
import { evaluate, stallSpeed, type Evaluation } from "../model/evaluate";
import { writeChoices } from "../model/fields";
import { latticeShape } from "../model/geometry";
import { batteryMove } from "../model/packaging";
import {
  belowRecommended,
  motorFix,
  rotorMargins,
} from "../model/rotorMargins";
import { selectedAirfoil } from "../model/airfoil";
import { startsOf } from "../model/starts";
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

test("a balance point inside, ahead of and behind the calculated limits", () => {
  const inside = solved(draftOf(survey));
  expect(inside.reading).toEqual({ status: "inside", label: null });
  expect(inside.evidence("cg")?.finding).toBe("met");

  const ahead = solved(draftOf(survey, { [BATTERY]: "-150" }));
  expect(ahead.cgMm[0]).toBeLessThan(ahead.range.forwardMm!);
  expect(ahead.reading.label).toMatch(/^CG \d+% too far forward$/);
  expect(ahead.evidence("cg")?.finding).toBe("not-met");

  const behind = solved(draftOf(survey, { [BATTERY]: "400" }));
  expect(behind.cgMm[0]).toBeGreaterThan(behind.range.aftMm!);
  expect(behind.reading.label).toMatch(/^CG \d+% too far aft$/);
  expect(behind.result.comparable).toBe(false);
});

test("the aft limit is a tenth of the mean chord ahead of the neutral point", () => {
  const { geometry, range } = solved(draftOf(survey));
  const bare = calculatedLimits(draftOf(survey), geometry, []);
  expect(bare.marginPct).toBe(10);
  expect(range.aftMm).toBe(bare.aftMm);
  expect(range.target).toMatchObject({ pct: 23, isDefault: true });
});

test.each([
  ["vtol-survey", survey],
  ["hand-launched-survey", handLaunched],
])(
  "%s needs the whole elevator travel at the stall on its forward limit",
  (_, design) => {
    const draft = draftOf(design);
    const { geometry, range, result } = solved(draft);
    const section = selectedAirfoil(draft).section!.theory;
    const maxLift = Number(draft.choices.maxLift);
    const wing = geometry.wing!;
    const tail = geometry.surfaces.find(({ vertical }) => !vertical)!;
    const surfaces = [wing, tail].map((surface) => ({
      id: surface.id,
      label: surface.label,
      role: surface === wing ? ("wing" as const) : ("tail" as const),
      ...latticeShape(surface.stations),
      rootZ: 0,
      incidenceDeg: 0,
      twistDeg: 0,
      zeroLiftAlphaDeg: 0,
    }));
    const stallSpeedMps = stallSpeed(
      result.takeoffKg,
      geometry.liftingM2!,
      maxLift,
      1.225
    );
    const flight = analyzeFlightStability({
      aerodynamics: {
        surfaces,
        referenceAreaM2: geometry.liftingM2!,
        referenceSpanM: geometry.spanM!,
        referenceMacM: geometry.mac!.chord,
        airspeedMps: 1.5 * stallSpeedMps,
        altitudeM: 0,
        twistDeg: 0,
        zeroLiftAlphaDeg: section.zeroLiftAlphaDeg,
        cgX: range.forwardMm! / 1000,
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
    expect(flight.elevator![0].deflectionDeg).toBeLessThan(-24);
    expect(flight.elevator![0].deflectionDeg).toBeGreaterThan(-26);
  }
);

test("launch and landing are both judged, and the label says which", () => {
  const { range } = solved(
    draftOf(survey, { cgForwardMm: "50", cgAftMm: "100" })
  );
  expect(cgReading(range, [80, 80]).status).toBe("inside");
  expect(cgReading(range, [80, 120]).label).toBe(
    "CG 6% too far aft at landing"
  );
  expect(cgReading(range, [120, 80]).label).toBe("CG 6% too far aft");
  expect(cgReading(range, [80, 40]).label).toBe(
    "CG 3% too far forward at landing"
  );
});

test("a missing airfoil is named and leaves no forward limit", () => {
  const draft = draftOf(survey, { airfoilDesignation: "" });
  expect(evaluate(draft)).toMatchObject({
    status: "blocked",
    missing: [expect.objectContaining({ id: "airfoilDesignation" })],
  });
  const geometry = geometryOf(draft);
  const range = cgRange(draft, geometry, []);
  expect(range.forwardMm).toBeNull();
  expect(range.aftMm).not.toBeNull();
  expect(range.calculated.needs).toEqual([
    { path: "airfoil", label: "Airfoil", need: "airfoil" },
  ]);
  const check = balanceCheck(draft, evaluate(draft), startsOf(draft))!;
  expect(check.reading).toMatchObject({ status: "open" });
  // The side that is known still counts.
  expect(cgReading(range, [range.aftMm! + 10, range.aftMm! + 10])).toMatchObject({
    status: "outside",
    label: expect.stringMatching(/too far aft/),
  });
});

test("the pitching moment of the chosen section moves the forward limit", () => {
  const forward = (airfoilDesignation: string) =>
    solved(draftOf(survey, { airfoilDesignation })).range.forwardMm!;
  expect(forward("4412")).not.toBeCloseTo(forward("0012"), 0);
});

test("an entered limit or target replaces the calculated one", () => {
  const { range } = solved(
    draftOf(survey, { cgForwardMm: "60", [CG_TARGET.id]: "25" })
  );
  expect(range.forwardMm).toBe(60);
  expect(range.typed).toEqual({ forward: true, aft: false });
  expect(range.aftMm).toBe(range.calculated.aftMm);
  expect(range.target).toMatchObject({ pct: 25, isDefault: false });
});

test("a flying wing uses its elevons and has no default target", () => {
  const { range, evidence } = solved(
    draftOf(tailSitter, { airfoilDesignation: "23112" })
  );
  expect(range.target).toBeNull();
  expect(range.calculated).toMatchObject({
    marginPct: 5,
    trim: { name: "elevon", deg: 20 },
    needs: [],
  });
  expect(range.forwardMm).not.toBeNull();
  expect(evidence("cg")?.finding).not.toBe("not-checked");
  const larger = solved(
    draftOf(tailSitter, {
      airfoilDesignation: "23112",
      ctrlAileronInnerPct: "30",
    })
  );
  expect(larger.range.forwardMm).toBeLessThan(range.forwardMm!);
});

test("moving the battery as advised puts the balance on target", () => {
  const draft = draftOf(survey, { [BATTERY]: "400" });
  const { geometry, loads, range } = solved(draft);
  const move = batteryMove(draft, geometry, loads, range);
  if (!move || move === "blocked") throw Error("no move");
  expect(move.onTarget).toBe(true);
  const after = solved(writeChoices(draft, { [BATTERY]: String(move.toMm) }));
  expect(after.cgMm[0]).toBeCloseTo(range.target!.mm, 3);
});

test("a front pair below its margin warns while the total passes", () => {
  const draft = draftOf(survey);
  const { geometry, loads, result, evidence, range } = solved(draft);
  expect(evidence("lift-thrust")?.finding).not.toBe("not-met");
  expect(evidence("lift-margin")?.finding).toBe("warning");
  const short = rotorMargins(draft, loads)!.filter(belowRecommended);
  expect(short.map(({ id }) => id)).toEqual(["lift0", "lift2"]);

  const fix = motorFix(draft, geometry, loads, result, range);
  if (fix?.cause !== "placement") throw Error("wrong cause");
  expect(fix.byMm).toBeLessThan(0);
  expect(fix.cgShiftMm).toBeLessThan(0);
  const after = solved(writeChoices(draft, fix.changes));
  expect(after.cgMm[0]).toBeCloseTo(range.target!.mm, 0);
  expect(after.evidence("lift-margin")?.finding).toBe("met");
  const [first, ...others] = rotorMargins(
    writeChoices(draft, fix.changes),
    after.loads
  )!;
  for (const { margin } of others) expect(margin).toBeCloseTo(first.margin, 1);
});

test("a motor that cannot hold its share fails even though the total passes", () => {
  const { evidence, result } = solved(
    draftOf(survey, {
      avionicsMass: "2.5",
      "equipment.lift0.x": "60",
      "equipment.lift2.x": "60",
    })
  );
  expect(evidence("lift-thrust")?.finding).not.toBe("not-met");
  expect(evidence("lift-margin")?.finding).toBe("not-met");
  expect(result.comparable).toBe(false);
});

test("motors that are short only because of the CG are not told to move", () => {
  const draft = draftOf(survey);
  const { changes } = motorFix(
    draft,
    ...(({ geometry, loads, result, range }) =>
      [geometry, loads, result, range] as const)(solved(draft))
  ) as { changes: Record<string, string> };
  const placed = writeChoices(draft, { ...changes, [BATTERY]: "-100" });
  const { geometry, loads, result, range } = solved(placed);
  expect(motorFix(placed, geometry, loads, result, range)?.cause).toBe("cg");
});

test("the alert shows on Equipment without moving anything", async () => {
  const study = testStudy(draftOf(survey, { [BATTERY]: "400" }).choices);
  const { rows } = renderDrones("/equipment", study);
  expect(await screen.findByText(/^CG \d+% too far aft$/)).toBeInTheDocument();
  expect(rows.get(study.id)!.draft.choices[BATTERY]).toBe("400");
});

test("the alert shows in the top view on Design, and its button fixes it", async () => {
  const user = userEvent.setup();
  const study = testStudy(draftOf(survey, { [BATTERY]: "400" }).choices);
  const { rows } = renderDrones("/design", study);
  await user.click(await screen.findByText("Top"));
  expect(screen.getAllByText(/^CG \d+% too far aft$/)).toHaveLength(2);
  await user.click(screen.getByText("Move the battery"));
  await waitFor(() =>
    expect(rows.get(study.id)!.draft.choices[BATTERY]).not.toBe("400")
  );
  expect(screen.queryByText(/too far aft/)).not.toBeInTheDocument();
});

test("the front motor warning gives the position that fixes it", async () => {
  const user = userEvent.setup();
  const study = testStudy(draftOf(survey).choices);
  renderDrones("/equipment", study);
  expect(
    await screen.findByText(/Front lift motors at 1\.67 times their load/)
  ).toBeInTheDocument();
  expect(
    screen.getByText(/Moving the front motors 177 mm forward and the battery 81 mm aft gives 2\.07\./)
  ).toBeInTheDocument();
  await user.click(screen.getByText("Move the motors and battery"));
  await waitFor(() =>
    expect(screen.queryByText(/times their load/)).not.toBeInTheDocument()
  );
});

test("Balance offers the calculated limits and names what is missing", async () => {
  const user = userEvent.setup();
  const study = testStudy(draftOf(survey, { airfoilDesignation: "" }).choices);
  renderDrones("/equipment", study);
  await user.click(await screen.findByRole("button", { name: "Balance" }));
  expect(screen.getByLabelText(/^CG target/)).toHaveAttribute(
    "placeholder",
    "23"
  );
  expect(screen.getByLabelText(/^Aft CG limit/)).toHaveAttribute(
    "placeholder",
    "125.6"
  );
  expect(screen.getByLabelText(/^Forward CG limit/)).not.toHaveAttribute(
    "placeholder"
  );
  expect(screen.getByText(/forward limit needs/)).toHaveTextContent(
    "airfoil (Airfoil)"
  );
});
