import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { geometryOf } from "../model/designFields";
import { FUEL_KG_PER_LITRE } from "../model/engine";
import { equipment } from "../model/equipment";
import { evaluate, type Evaluation } from "../model/evaluate";
import { writeChoices } from "../model/fields";
import { bodyCutAt, bodyVolume } from "../model/geometry";
import { BATTERIES, HARDWARE } from "../model/hardware";
import { LIFT_ID, LIFT_SYSTEMS } from "../model/liftSystem";
import { changeEngineMount } from "../model/powerSystem";
import { discsOf } from "../model/propellerClearance";
import { setStudyStore } from "../storage/studyStore";
import { FLYING_WING } from "./fixtures";
import { renderDrones, testStudy } from "./renderDrones";

afterEach(() => setStudyStore(null));

const BSFC = 600;
const PETROL = {
  ...FLYING_WING,
  propulsionType: "reciprocating",
  engineId: "dle55ra",
  engineInstallKg: "1.2",
  bsfcGKwh: String(BSFC),
};
const VTOL = {
  launch: "vtol",
  lift: "separate",
  landing: "vertical",
  hoverTimeS: "60",
  hoverFm: "60",
  packPower: "1200",
  [LIFT_ID]: "vl6013-210-22-12s",
};
const draftOf = (changes: Record<string, string> = {}) =>
  testStudy({ ...PETROL, ...changes }).draft;
const solved = (changes: Record<string, string> = {}): Evaluation => {
  const result = evaluate(draftOf(changes));
  if (result.status !== "ok") throw new Error(JSON.stringify(result));
  return result;
};
const kgOf = ({ items }: Evaluation, name: string) =>
  items.find(({ label }) => label === name)?.kg;
const found = ({ evidence }: Evaluation, id: string) =>
  evidence.find((item) => item.id === id)?.finding;

test("identifiers in saved studies still name the same products", () => {
  const packs = ["3700", "5200", "16000"];
  const drives = ["920-11", "800-12", "920-12"];
  const saved = [
    ...packs.flatMap((pack) => drives.map((drive) => `x2820-${drive}-${pack}`)),
    "at5220-6s-380-18-16000",
    "at5220-12s-220-18-16000",
    "at5220-12s-220-18-22000",
  ];
  const ids = HARDWARE.map(({ id }) => id);
  expect(saved.filter((id) => !ids.includes(id))).toEqual([]);
  const lifts = LIFT_SYSTEMS.map(({ id }) => id);
  expect(lifts).toEqual(
    expect.arrayContaining([
      "mn3508-580-14-4s",
      "mn3508-380-15-6s",
      "mn5008-340-18-6s",
      "mn601-170-21-12s",
    ])
  );
});

test("the engine burns fuel for its shaft work and keeps a reserve", () => {
  const result = solved();
  const { fuel, packs } = result.energy;
  const shaftWh = packs
    .flatMap(({ phases }) => phases)
    .reduce(
      (sum, { engine, minutes }) => sum + (engine!.levelW * minutes) / 60,
      0
    );
  // Climb adds a little to level flight for the whole time.
  const levelKg = (shaftWh * BSFC) / 1e6;
  expect(fuel!.burnedKg).toBeGreaterThan(levelKg);
  expect(fuel!.burnedKg).toBeLessThan(levelKg * 1.1);
  expect(fuel!.reserveKg / fuel!.loadedKg).toBeCloseTo(0.2, 9);
  expect(fuel!.litres * FUEL_KG_PER_LITRE).toBeCloseTo(fuel!.loadedKg, 9);
  expect(kgOf(result, "Fuel")).toBe(fuel!.loadedKg);
  expect(kgOf(result, "Propulsion")).toBeCloseTo(1.62 + 1.2, 9);
});

test("the battery of a petrol aircraft carries the electronics and the hover only", () => {
  const { energy } = solved();
  const [{ phases, drawnWh }] = energy.packs;
  expect(drawnWh).toBeCloseTo(
    phases.reduce((sum, { auxiliaryWh }) => sum + auxiliaryWh, 0),
    9
  );
  const hovering = solved(VTOL).energy;
  expect(hovering.hoverWh).toBeGreaterThan(0);
  const [pack] = hovering.packs;
  expect(pack.drawnWh - hovering.hoverWh).toBeCloseTo(
    pack.phases.reduce((sum, { auxiliaryWh }) => sum + auxiliaryWh, 0),
    6
  );
});

test("a chosen lift battery brings its mass, voltage and current", () => {
  const battery = BATTERIES.find(({ id }) => id === "12s-22000-1s2p")!;
  const fitted = solved({ ...VTOL, liftBatteryId: battery.id });
  expect(fitted.batteryKg).toBe(battery.kg);
  const { test: bench } = LIFT_SYSTEMS.find(({ id }) => id === VTOL[LIFT_ID])!;
  expect(4 * bench.amps <= battery.pulseA!).toBe(true);
  expect(found(fitted, "lift-supply")).toBe("met");
  expect(
    found(solved({ ...VTOL, liftBatteryId: "14s-22000" }), "lift-supply")
  ).toBe("not-met");
  expect(found(solved(VTOL), "lift-supply")).toBe("not-checked");
});

test("choosing petrol waits for the engine and refuses tilting motors", async () => {
  const user = userEvent.setup();
  const study = testStudy(FLYING_WING);
  const { rows } = renderDrones("/equipment", study);
  await user.click(await screen.findByRole("button", { name: "Petrol" }));
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Petrol engine" }),
    "dle55ra"
  );
  await vi.waitFor(() =>
    expect(rows.get(study.id)!.draft.choices).toMatchObject({
      propulsionType: "reciprocating",
      engineId: "dle55ra",
    })
  );
  expect(evaluate(rows.get(study.id)!.draft)).toMatchObject({
    status: "blocked",
    missing: expect.arrayContaining([
      expect.objectContaining({ id: "engineInstallKg" }),
      expect.objectContaining({ id: "bsfcGKwh" }),
    ]),
  });
  expect(evaluate(draftOf({ ...VTOL, lift: "tilt" }))).toMatchObject({
    status: "blocked",
    conflicts: [{ step: "equipment" }],
  });
});

test("the offered lift motors let a mass close that did not", async () => {
  const user = userEvent.setup();
  const study = testStudy({
    ...PETROL,
    ...VTOL,
    engineId: "dle20ra",
    packPower: FLYING_WING.packPower,
    [LIFT_ID]: "mn3508-380-15-6s",
  });
  expect(evaluate(study.draft).status).toBe("failed");
  const { rows } = renderDrones("/equipment", study);
  await user.click(await screen.findByRole("button", { name: /^Use / }));
  await vi.waitFor(() => {
    const result = evaluate(rows.get(study.id)!.draft);
    if (result.status !== "ok") throw Error(result.status);
    expect(["met", "warning"]).toContain(found(result, "lift-thrust"));
  });
});

test("a petrol pusher opens the aft end of the body and drives behind it", () => {
  const draft = draftOf({
    layout: "conventional",
    bodyShape: "sections",
    bodySections: "0 0 0 100 0; 50 100 100 40 0; 100 10 10 100 15",
    bodyLength: "2",
    bodyNose: "0.5",
    bodyWidth: "0.2",
    bodyHeight: "0.25",
    engineMount: "pusher",
    "equipment.engine.length": "171",
    "equipment.engine.width": "150",
    "equipment.engine.height": "180",
  });
  const geometry = geometryOf(draft);
  const body = geometry.body!;
  const tractor = geometryOf(changeEngineMount(draft, "tractor")).body!;
  expect(bodyCutAt(body, 0.5)).toEqual(bodyCutAt(tractor, 0.5));
  expect(bodyCutAt(body, 2)).toMatchObject({ width: 0.15, height: 0.18, centre: 0 });
  expect(bodyVolume(body)).toBeGreaterThan(bodyVolume(tractor));
  const engine = equipment(draft, geometry, null).find(({ id }) => id === "engine")!;
  expect(engine.point[0] - 0.171 / 2).toBeCloseTo(body.noseX + body.length);
  const [disc] = discsOf(engine);
  expect(disc.level).toBeCloseTo(body.noseX + body.length + 0.171);
  expect(disc.radius * 2).toBeCloseTo(0.5842, 6);
  const electric = writeChoices(draft, { propulsionType: "battery", motorCount: "1", tail: "u" });
  expect(bodyVolume(geometryOf(electric).body!)).toBeCloseTo(
    bodyVolume(tractor),
    9
  );
});

test("a petrol aircraft needs a tank that holds its fuel before it can be compared", async () => {
  const user = userEvent.setup();
  const study = testStudy(PETROL);
  const { rows } = renderDrones("/equipment", study);
  expect(found(solved(), "fuel-tank")).toBe("not-checked");
  expect(solved().comparable).toBe(false);

  await user.click(
    await screen.findByRole("button", { name: "Use the suggested tank" })
  );
  const sized = () => {
    const result = evaluate(rows.get(study.id)!.draft);
    if (result.status !== "ok") throw Error(result.status);
    return result;
  };
  await vi.waitFor(() => expect(found(sized(), "fuel-tank")).toBe("met"));
  const { choices } = rows.get(study.id)!.draft;
  const litres =
    ["length", "width", "height"].reduce(
      (all, side) => all * Number(choices[`equipment.fuel.${side}`]),
      1
    ) / 1e6;
  expect(litres / sized().energy.fuel!.litres).toBeCloseTo(1.05, 2);
  expect(
    found(solved({ ...choices, "equipment.fuel.length": "20" }), "fuel-tank")
  ).toBe("not-met");
});
