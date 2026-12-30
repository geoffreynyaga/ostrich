import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";

import { controlFields, noRudder } from "../model/controlFields";
import { controlAnalysis } from "../model/controls";
import {
  boomsOnAileron,
  controlLines,
  controlPlan,
  controlSurfaces,
  servosOnHinge,
} from "../model/controlSurfaces";
import { geometryOf } from "../model/designFields";
import { DESIGNS } from "../model/designs";
import { equipment } from "../model/equipment";
import { checkAssembly, evaluateFlight } from "../model/evaluate";
import { writeChoices } from "../model/fields";
import { clashes } from "../model/packaging";
import { roughMasses, startsOf } from "../model/starts";
import { studyFile } from "../model/studyFile";
import { sectionAt } from "../model/vortexLattice";
import { FLYING_WING } from "./fixtures";
import { openSection, renderDrones, testStudy } from "./renderDrones";

const { choices } = DESIGNS.find(({ id }) => id === "vtol-survey")!;
const { draft } = testStudy(choices);
const geometry = geometryOf(draft);
const surfacesOf = (changes: Record<string, string> = {}) => {
  const changed = writeChoices(draft, changes);
  const found = controlSurfaces(
    changed,
    geometryOf(changed),
    equipment(changed, geometryOf(changed), null)
  );
  return Object.fromEntries(found.map((control) => [control.id, control]));
};
const rudderOf = (changes: Record<string, string> = {}) => {
  const result = controlAnalysis(writeChoices(draft, changes));
  if (result.status !== "ok") throw Error(result.message);
  return result.rudder;
};

test("a conventional tail has a rudder, and blank entries are marked", () => {
  const { rudder } = surfacesOf();
  const [root] = rudder.on.stations;
  expect(rudder.on.id).toBe("fin");
  expect(rudder.fromBodyMm).toEqual([0, 586]);
  expect(rudder.chordMm[0]).toBeCloseTo(0.275 * 195.3, 6);
  expect(rudder.hinge![0][0]).toBeCloseTo(root.x + 0.725 * root.chord, 9);
  expect(rudder.maxDeflectionDeg).toEqual({ left: 30, right: 30 });
  expect(Object.keys(rudder.estimated)).toEqual([
    "lower",
    "upper",
    "chord",
    "maxDeflection",
  ]);
  const entered = surfacesOf({
    ctrlRudderLowerPct: "10",
    ctrlRudderUpperPct: "90",
    ctrlRudderChordPct: "40",
    ctrlRudderMaxDeg: "25",
  }).rudder;
  expect(entered.fromBodyMm[0]).toBeCloseTo(58.6, 6);
  expect(entered.fromBodyMm[1]).toBeCloseTo(527.4, 6);
  expect(entered.estimated).toEqual({});
});

test("each hinge line lies on the surface that carries it", () => {
  for (const { choices: made } of DESIGNS) {
    const { preview } = startsOf(testStudy(made).draft);
    const drawn = geometryOf(preview);
    for (const { on, ends, hinge, chordPct } of controlSurfaces(
      preview,
      drawn,
      []
    )) {
      ends.forEach((y, i) => {
        const { x, chord } = sectionAt(on, y);
        expect(hinge![i][0]).toBeCloseTo(x + (1 - chordPct / 100) * chord, 9);
      });
    }
  }
});

test("both sides are drawn, and lines keep to the control surfaces", () => {
  const controls = Object.values(surfacesOf());
  const lines = controlLines(controls, geometry.thickness!, geometry.body);
  // Two skins on each side for the aileron and elevator, and on the rudder.
  expect(lines).toHaveLength(10);
  const ys = lines.slice(0, 4).flatMap((line) => line.map(([, y]) => y));
  const [inner, outer] = surfacesOf().aileron.ends;
  expect(Math.max(...ys)).toBeCloseTo(outer, 9);
  expect(Math.min(...ys)).toBeCloseTo(-outer, 9);
  expect(Math.min(...ys.map(Math.abs))).toBeCloseTo(inner, 9);
  const plan = controlPlan(controls);
  expect(plan).toHaveLength(4);
  expect(plan[1]).toEqual(plan[0].map(([x, y]) => [x, -y]));
});

test("an all-moving elevator has no hinge line", () => {
  const { elevator } = surfacesOf({ ctrlElevatorChordPct: "100" });
  expect(elevator.hinge).toBeNull();
  expect(controlPlan([elevator])).toEqual([]);
});

test("layouts without a fin and tail-sitters have no rudder", () => {
  const without: Record<string, string>[] = [
    { layout: "flying-wing" },
    { layout: "bwb" },
    { lift: "tail-sitter" },
  ];
  for (const changes of without) {
    const changed = writeChoices(draft, changes);
    expect(noRudder(changed)).toMatch(/rudder/);
    expect(surfacesOf(changes).rudder).toBeUndefined();
    expect(controlFields(changed).map(({ id }) => id)).not.toContain(
      "ctrlRudderChordPct"
    );
  }
  expect(noRudder(draft)).toBeNull();
  const { draft: tailless } = testStudy(FLYING_WING);
  const result = controlAnalysis(tailless);
  expect(result.status === "ok" && result.rudder.status).toBe("none");
  expect(
    controlSurfaces(tailless, geometryOf(tailless), []).map(({ label }) => label)
  ).toEqual(["Elevon"]);
});

test("the rudder check waits for a crosswind and a settled balance", () => {
  expect(rudderOf()).toEqual({
    status: "unavailable",
    message: "Enter the crosswind at landing to check the rudder.",
  });
  expect(
    rudderOf({ ctrlCrosswindKmh: "12", "equipment.battery.x": "" })
  ).toEqual({
    status: "unavailable",
    message: "Confirm positions on Equipment to check the rudder.",
  });
});

test("more wind needs more rudder, until the travel runs out", () => {
  const [light, strong] = ["10", "20"].map((wind) =>
    rudderOf({ ctrlCrosswindKmh: wind })
  );
  if (light.status !== "ok" || strong.status !== "ok") throw Error("No result");
  expect(light.rudderDeg).toBeGreaterThan(0);
  expect(strong.rudderDeg).toBeGreaterThan(light.rudderDeg);
  expect([light.holds, strong.holds]).toEqual([true, false]);
  // A larger rudder chord needs less travel.
  const larger = rudderOf({ ctrlCrosswindKmh: "10", ctrlRudderChordPct: "45" });
  expect(larger.status === "ok" && larger.rudderDeg).toBeLessThan(
    light.rudderDeg
  );
});

test("a servo behind the hinge line is reported and left where it is", () => {
  const parts = equipment(draft, geometry, null);
  const found = servosOnHinge(Object.values(surfacesOf()), parts);
  expect(found.map(({ ids }) => ids)).toEqual([["left", "right"]]);
  expect(found[0].overMm).toBeCloseTo(7.95, 2);
  const forward = parts.map((part) => ({
    ...part,
    point: [part.point[0] - 0.008, part.point[1], part.point[2]] as const,
  }));
  expect(
    servosOnHinge(
      Object.values(surfacesOf()),
      forward as unknown as typeof parts
    )
  ).toEqual([]);
  // A narrower aileron chord moves the hinge line aft of it as well.
  const narrow = Object.values(surfacesOf({ ctrlAileronChordPct: "20" }));
  expect(servosOnHinge(narrow, parts)).toEqual([]);
});

const fileOf = (made: Record<string, string>) => {
  const study = testStudy(made);
  const result = checkAssembly(study.draft, evaluateFlight(study.draft));
  return studyFile(
    study,
    startsOf(study.draft),
    result.status === "ok" ? result : null
  ).derived!;
};

test("the study file holds every control surface and the tail ribs", () => {
  const { controls, tailRibs, ribs } = fileOf({
    ...choices,
    ctrlAileronInnerPct: "60",
  });
  expect(controls.noRudder).toBeNull();
  expect(controls.surfaces.map(({ id, on }) => [id, on])).toEqual([
    ["aileron", "wing"],
    ["elevator", "tailplane"],
    ["rudder", "fin"],
  ]);
  const [aileron] = controls.surfaces;
  expect(aileron.fromCentrelineMm[0]).toBeCloseTo(884.49, 2);
  expect(aileron.fromBodyMm[0]).toBeCloseTo(809.49, 2);
  expect(aileron.hinge).toHaveLength(2);
  expect(aileron.maxDeflectionDeg).toEqual({ up: 20, down: 20 });
  expect(aileron.estimated).not.toHaveProperty("inner");
  expect(aileron.estimated).toHaveProperty("outer");
  expect(ribs!.formula.count).toBe(10);
  expect(
    tailRibs.map(({ on, places, formula }) => [
      on,
      places.length,
      formula.count,
    ])
  ).toEqual([
    ["tailplane", 5, 5],
    ["fin", 7, 7],
  ]);
});

test("the study file says why a tailless aircraft has no rudder", () => {
  const { controls, tailRibs } = fileOf(FLYING_WING);
  expect(controls.surfaces.map(({ id }) => id)).toEqual(["aileron"]);
  expect(controls.noRudder).toMatch(/no rudder/);
  expect(tailRibs).toEqual([]);
});

test("the Controls step lists the surfaces and what to fix", async () => {
  renderDrones("/controls", testStudy({ ...choices, ctrlCrosswindKmh: "20" }));
  const row = await screen.findByRole("row", { name: /^Rudder/ });
  expect(within(row).getByText("0 to 586")).toBeVisible();
  expect(within(row).getByText("30° left, 30° right")).toBeVisible();
  expect(within(row).getAllByText("(estimate)")).toHaveLength(4);
  await openSection("Rudder");
  expect(
    screen.getByRole("textbox", { name: /^Rudder chord ratio/ })
  ).toBeVisible();
  expect(
    screen.getByText(/Left servo and right servo reach 8 mm behind the aileron hinge line/)
  ).toBeVisible();
  expect(screen.getByRole("alert")).toHaveTextContent(
    /20 km\/h crosswind needs 45\.3° of rudder/
  );
});

test("the Controls step of a flying wing says it has no rudder", async () => {
  renderDrones("/controls", testStudy(FLYING_WING));
  expect(
    await screen.findByText("This layout has no fin, so it has no rudder.")
  ).toBeVisible();
  expect(screen.queryByLabelText(/^Rudder/)).toBeNull();
});

/** The survey aircraft with both lift booms at a share of the half-span. */
const boomsAt = (pct: number, changes: Record<string, string> = {}) => {
  const outMm = String((pct / 100) * (geometry.spanM! / 2) * 1000);
  return {
    ...choices,
    "equipment.lift1.y": `-${outMm}`,
    "equipment.lift3.y": outMm,
    ...changes,
  };
};
const aileronWith = (made: Record<string, string>) => {
  const { draft: study } = testStudy(made);
  const parts = equipment(study, geometry, null);
  const controls = controlSurfaces(study, geometry, parts);
  return {
    crossing: boomsOnAileron(controls, parts),
    ends: controls[0].ends.map((y) => (200 * y) / geometry.spanM!),
    parts,
    study,
  };
};

test("a blank aileron is clear of the lift booms wherever they are", () => {
  for (let pct = 15; pct <= 100; pct += 1) {
    const { crossing, ends } = aileronWith(boomsAt(pct));
    expect(crossing, `${pct}%`).toBeNull();
    expect(ends[1] - ends[0], `${pct}%`).toBeGreaterThanOrEqual(5);
  }
  expect(aileronWith(boomsAt(22)).ends).toEqual([
    expect.closeTo(62.5, 6),
    expect.closeTo(94, 6),
  ]);
  const [inner, outer] = aileronWith(boomsAt(80)).ends;
  expect(outer).toBeLessThan(80);
  expect(outer - inner).toBeCloseTo(31.5, 6);
  expect(aileronWith(boomsAt(60)).ends[0]).toBeGreaterThan(60);
});

test("no existing design draws a lift boom across an aileron", () => {
  for (const { id, choices: made } of DESIGNS) {
    const { draft: study } = testStudy(made);
    const starts = startsOf(study);
    const drawn = geometryOf(starts.preview);
    const parts = equipment(
      study,
      drawn,
      null,
      false,
      starts.preview,
      roughMasses(starts)
    );
    const controls = controlSurfaces(starts.preview, drawn, parts);
    expect(boomsOnAileron(controls, parts), id).toBeNull();
  }
});

test("one entered end stays and the blank one keeps clear of the booms", () => {
  const { crossing, ends } = aileronWith(
    boomsAt(80, { ctrlAileronInnerPct: "50" })
  );
  expect(crossing).toBeNull();
  expect(ends[0]).toBeCloseTo(50, 6);
  expect(ends[1]).toBeLessThan(80);
});

test("an entered aileron across the booms is reported and not moved", () => {
  const { crossing, ends, parts, study } = aileronWith(
    boomsAt(80, { ctrlAileronInnerPct: "60", ctrlAileronOuterPct: "95" })
  );
  expect(ends).toEqual([expect.closeTo(60, 6), expect.closeTo(95, 6)]);
  expect(crossing!.ids.sort()).toEqual(["lift0", "lift1", "lift2", "lift3"]);
  expect(clashes(study, geometry, parts)).toContainEqual(crossing);
});

test("a suggested servo stays on an aileron that the booms moved", () => {
  const made = Object.fromEntries(
    Object.entries(boomsAt(68)).filter(
      ([key]) => !/^equipment\.(left|right)\.[xyz]$/.test(key)
    )
  );
  const { ends, parts } = aileronWith(made);
  const servos = parts.filter(({ kind }) => kind === "servo");
  expect(servos).toHaveLength(2);
  for (const { id, point } of servos) {
    const out = (200 * Math.abs(point[1])) / geometry.spanM!;
    expect(Math.sign(point[1])).toBe(id === "left" ? -1 : 1);
    expect(out).toBeGreaterThan(ends[0]);
    expect(out).toBeLessThan(ends[1]);
  }
});

test("the Controls step moves an entered aileron clear of the booms", async () => {
  renderDrones(
    "/controls",
    testStudy(
      boomsAt(80, { ctrlAileronInnerPct: "60", ctrlAileronOuterPct: "95" })
    )
  );
  expect(
    await screen.findByText(/The lift booms cross the ailerons/)
  ).toBeVisible();
  fireEvent.click(
    screen.getByRole("button", { name: "Move the ailerons clear" })
  );
  await waitFor(() =>
    expect(screen.queryByText(/The lift booms cross the ailerons/)).toBeNull()
  );
});
