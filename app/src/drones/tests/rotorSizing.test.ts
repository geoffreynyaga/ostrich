import { expect, test } from "vitest";
import survey from "../model/designs/vtol-survey.json";
import { evaluateFlight, flightInputs } from "../model/evaluate";
import { writeChoices } from "../model/fields";
import { eightRotorSizing, equalDiscDiameterMm } from "../model/rotorSizing";
import { createStudy } from "../model/study";

const eight = createStudy("Survey", { ...survey, liftBooms: "two" }).draft;
const size = (changes: Record<string, string> = {}) =>
  eightRotorSizing(writeChoices(eight, changes));

test("only separate eight-rotor layouts get the compact system comparison", () => {
  expect(size({ liftBooms: "one" })).toBeNull();
  expect(size({ lift: "tilt" })).toBeNull();
  expect(size({ launch: "catapult" })).toBeNull();
});

test("each matched bench test uses its own mass and all eight controllers", () => {
  const result = size();
  if (result?.status !== "compared") throw new Error("Expected a comparison");
  const { best, trials, current } = result;
  expect(best?.system.id).toBe("mn4006-380-15-6s");
  expect(best?.amps).toBe(120);
  expect(best?.system.sizeMm[0]).toBeLessThan(current!.sizeMm[0]);
  expect(best?.system.kg).toBeLessThan(current!.kg);
  for (const { system, ratio } of trials) {
    expect(system.volts).toBe(result.battery.volts);
    const flight = evaluateFlight(
      writeChoices(eight, { liftSystemId: system.id })
    );
    if (flight.status !== "ok") throw new Error("Expected solved mass");
    expect(ratio).toBeCloseTo((8 * system.test.thrustKg) / flight.takeoffKg);
    if (system.propDiameterMm < best!.system.propDiameterMm)
      expect(ratio).toBeLessThan(2);
  }
  expect(eight.choices.liftSystemId).toBe(survey.liftSystemId);
});

test("a pack below the measured current disqualifies a high-thrust set", () => {
  const result = size({ hardwareId: "at3520-6s-550-14-8000" });
  if (result?.status !== "compared") throw new Error("Expected a comparison");
  const trial = result.trials.find(
    ({ system }) => system.id === "mn4006-380-15-6s"
  )!;
  expect(trial.ratio).toBeGreaterThan(2);
  expect(trial.amps).toBeGreaterThan(result.battery.pulseA!);
  expect(trial.powerOK).toBe(false);
  expect(result.best).not.toBe(trial);
});

test("unresolved mass or battery never produces a recommendation", () => {
  expect(size({ payloadMass: "" })?.status).toBe("blocked");
  expect(
    size({ propulsionType: "reciprocating", engineId: "dle55ra" })?.status
  ).toBe("battery");
  expect(size({ hardwareId: "" })?.status).toBe("battery");
  expect(
    eightRotorSizing({ ...eight, provisional: ["hardwareId"] })?.status
  ).toBe("battery");
});

test("petrol sizing keeps the pusher geometry and excludes position edits", () => {
  const draft = writeChoices(eight, {
    propulsionType: "reciprocating",
    engineId: "dle55ra",
    engineMount: "pusher",
    "equipment.engine.length": "171",
    "equipment.engine.width": "90",
    "equipment.engine.height": "158",
    "equipment.engine.x": "150",
    liftBatteryId: "6s-16000",
    engineInstallKg: "1.2",
    bsfcGKwh: "600",
  });
  const flight = flightInputs(draft);
  expect(flight.choices.engineMount).toBe("pusher");
  expect(flight.choices["equipment.engine.width"]).toBe("90");
  expect(flight.choices["equipment.engine.x"]).toBeUndefined();
  expect(eightRotorSizing(flight)?.status).toBe("compared");
});

test("the geometric reference preserves disc area but cannot select a motor", () => {
  const diameter = equalDiscDiameterMm(eight)!;
  expect(diameter / 25.4).toBeCloseTo(12.73, 2);
  expect(8 * diameter ** 2).toBeCloseTo(4 * (18 * 25.4) ** 2);
  expect(
    equalDiscDiameterMm({ ...eight, provisional: ["liftSystemId"] })
  ).toBeNull();
});

test("a heavier payload rules out the compact combinations", () => {
  const result = size({ payloadMass: "5" });
  if (result?.status !== "compared") throw new Error("Expected a comparison");
  expect(result.best).toBeUndefined();
});

test("requested hover energy needs a resolved figure of merit", () => {
  expect(size({ hoverFm: "" })?.status).toBe("blocked");
  expect(size({ hoverTimeS: "-1" })?.status).toBe("blocked");
  expect(size({ hoverTimeS: "0", hoverFm: "" })).toMatchObject({
    status: "compared", hoverIncluded: false,
  });
});
