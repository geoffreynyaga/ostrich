import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { controlAnalysis } from "../model/controls";
import { boomsOnAileron, controlSurfaces } from "../model/controlSurfaces";
import { geometryOf } from "../model/designFields";
import { DESIGNS } from "../model/designs";
import { equipment } from "../model/equipment";
import { checkAssembly, evaluateFlight } from "../model/evaluate";
import { writeChoices } from "../model/fields";
import { startsOf } from "../model/starts";
import { studyFile } from "../model/studyFile";
import { setStudyStore } from "../storage/studyStore";
import { renderDrones, testStudy } from "./renderDrones";

afterEach(() => setStudyStore(null));

const { choices } = DESIGNS.find(({ id }) => id === "vtol-survey")!;
const { draft } = testStudy(choices);
const rudderOf = (changes: Record<string, string> = {}) => {
  const result = controlAnalysis(writeChoices(draft, changes));
  if (result.status !== "ok") throw Error(result.message);
  return result.rudder;
};

test("the rudder waits for a crosswind, then needs more travel in more wind", () => {
  expect(rudderOf().status).toBe("unavailable");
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

test("the Controls step moves an entered aileron clear of the booms", async () => {
  const user = userEvent.setup();
  // Both lift booms stand at 80% of the half-span, inside the entered aileron.
  const outMm = String(0.8 * (2948.3 / 2));
  const study = testStudy({
    ...choices,
    "equipment.lift1.y": `-${outMm}`,
    "equipment.lift3.y": outMm,
    ctrlAileronInnerPct: "60",
    ctrlAileronOuterPct: "95",
  });
  const crossing = (of: typeof draft) => {
    const geometry = geometryOf(of);
    const parts = equipment(of, geometry, null);
    return boomsOnAileron(controlSurfaces(of, geometry, parts), parts);
  };
  expect(crossing(study.draft)).not.toBeNull();
  const { rows } = renderDrones("/controls", study);
  const row = await screen.findByRole("row", { name: /^Rudder/ });
  expect(within(row).getByText("0 to 586")).toBeVisible();
  await user.click(
    screen.getByRole("button", { name: "Move the ailerons clear" })
  );
  await waitFor(() =>
    expect(crossing(rows.get(study.id)!.draft)).toBeNull()
  );
  expect(screen.queryByText(/The lift booms cross the ailerons/)).toBeNull();
});
