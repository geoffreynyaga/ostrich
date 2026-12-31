import survey from "../model/designs/vtol-survey.json";
import { evaluateFlight } from "../model/evaluate";
import { writeChoices } from "../model/fields";
import { eightRotorSizing } from "../model/rotorSizing";
import { createStudy } from "../model/study";

const eight = createStudy("Survey", { ...survey, liftBooms: "two" }).draft;
const size = (changes: Record<string, string> = {}) =>
  eightRotorSizing(writeChoices(eight, changes));
function compared(changes: Record<string, string> = {}) {
  const result = size(changes);
  if (result?.status !== "compared") throw new Error("Expected a comparison");
  return result;
}

test("the eight-rotor choice is the smallest that lifts twice its own solved mass on the pack fitted", () => {
  const { best, trials, battery } = compared();
  expect(best?.system.id).toBe("mn4006-380-15-6s");
  for (const { system, ratio } of trials) {
    expect(system.volts).toBe(battery.volts);
    const flight = evaluateFlight(
      writeChoices(eight, { liftSystemId: system.id })
    );
    if (flight.status !== "ok") throw new Error("Expected solved mass");
    expect(ratio).toBeCloseTo((8 * system.test.thrustKg) / flight.takeoffKg);
    if (system.propDiameterMm < best!.system.propDiameterMm)
      expect(ratio).toBeLessThan(2);
  }

  const weakPack = compared({ hardwareId: "at3520-6s-550-14-8000" });
  const strong = weakPack.trials.find(
    ({ system }) => system.id === best!.system.id
  )!;
  expect(strong.ratio).toBeGreaterThan(2);
  expect(strong.amps).toBeGreaterThan(weakPack.battery.pulseA!);
  expect(weakPack.best?.system.id).not.toBe(strong.system.id);
  expect(compared({ payloadMass: "5" }).best).toBeUndefined();
});

test("unresolved mass, battery or hover figures give no recommendation", () => {
  expect(size({ payloadMass: "" })?.status).toBe("blocked");
  expect(size({ hoverFm: "" })?.status).toBe("blocked");
  expect(size({ hardwareId: "" })?.status).toBe("battery");
  expect(
    eightRotorSizing({ ...eight, provisional: ["hardwareId"] })?.status
  ).toBe("battery");
});
