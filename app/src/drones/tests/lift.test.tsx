import survey from "../model/designs/vtol-survey.json";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { geometryOf } from "../model/designFields";
import { equipment, placement } from "../model/equipment";
import { evaluate, type Evaluation } from "../model/evaluate";
import { HARDWARE } from "../model/hardware";
import {
  LIFT_ID,
  LIFT_SYSTEMS,
  liftChecks,
} from "../model/liftSystem";
import { drawnDiscClashes } from "../model/packaging";
import type { Draft } from "../model/study";
import { setStudyStore } from "../storage/studyStore";
import { FLYING_WING } from "./fixtures";
import { renderDrones, testStudy } from "./renderDrones";

afterEach(() => setStudyStore(null));

const VTOL = { launch: "vtol", lift: "separate", landing: "vertical" };
const KIT = "at5220-6s-380-18-16000";
const LIFT = "mn5008-340-18-6s";
const draftOf = (choices: Record<string, string>): Draft =>
  testStudy({ ...FLYING_WING, ...choices }).draft;
const solved = (draft: Draft) => {
  const result = evaluate(draft);
  expect(result.status).toBe("ok");
  return result as Evaluation;
};
const found = ({ evidence }: Evaluation, id: string) =>
  evidence.find((item) => item.id === id)?.finding;

const TILT = { ...VTOL, lift: "tilt", hardwareId: KIT, [LIFT_ID]: LIFT };

test("overlapping propellers are moved apart from Equipment", async () => {
  const user = userEvent.setup();
  const choices = { ...FLYING_WING, ...TILT, lift: "separate" };
  const { draft } = testStudy(choices);
  const parts = equipment(draft, geometryOf(draft), solved(draft));
  const drive = parts.find(({ id }) => id === "motor0")!;
  const lift = parts.find(({ id }) => id === "lift0")!;
  const study = testStudy({
    ...choices,
    ...placement("lift0", [drive.point[0], drive.point[1], lift.point[2]]),
  });
  const { rows } = renderDrones("/equipment", study);
  await screen.findByText(/Propellers overlap/);
  await user.click(
    screen.getByRole("button", { name: "Move the lift motors clear" })
  );
  await vi.waitFor(() => {
    const saved = rows.get(study.id)!.draft;
    const restored = equipment(saved, geometryOf(saved), solved(saved));
    expect(restored.some(({ id }) => id === "lift0")).toBe(true);
    expect(restored.some(({ id }) => id === "motor0")).toBe(true);
    expect(drawnDiscClashes(restored)).toEqual([]);
  });
  expect(screen.queryByText(/Propellers overlap/)).toBeNull();
});

test("installed lift hardware sets the mass and the thrust of each rotor", () => {
  const draft = draftOf({ ...TILT, motorCount: "4" });
  const result = solved(draft);
  const parts = equipment(draft, geometryOf(draft), result);
  // The tilting pair is the AT5220 kit. MN5008 motors stay at the rear.
  const thrust = Object.fromEntries(
    parts
      .filter(({ propDiameterMm }) => propDiameterMm)
      .map(({ id, benchKg }) => [id, benchKg])
  );
  expect(thrust).toEqual({
    tilt0: 6.733,
    tilt1: 6.733,
    lift1: 4.215,
    lift3: 4.215,
  });
  expect(parts.reduce((sum, { kg }) => sum + kg!, 0)).toBeCloseTo(
    result.takeoffKg,
    8
  );
  // MN5008 135 g, P18 propeller 31.5 g and AIR 40A 26 g.
  const liftKg = (from: Evaluation) =>
    from.items.find(({ label }) => label === "Lift rotors")?.kg;
  expect(liftKg(result)).toBeCloseTo(2 * 0.1925, 9);
  const eight = solved(draftOf({ ...survey, liftBooms: "two" }));
  expect(liftKg(eight)).toBeCloseTo(8 * 0.1925, 9);

  const { hardwareId: _, ...open } = TILT;
  const waiting = solved(draftOf(open));
  expect(found(waiting, "tilting-motors")).toBe("not-checked");
  expect(found(waiting, "lift-thrust")).toBeUndefined();
});

test("lift motors are judged on thrust, voltage and current", () => {
  const judged = (id: string) => {
    const result = solved(draftOf({ ...VTOL, hardwareId: KIT, [LIFT_ID]: id }));
    return [found(result, "lift-thrust"), found(result, "lift-supply")];
  };
  expect(judged("mn3508-380-15-6s")).toEqual(["not-met", "met"]);
  expect(judged(LIFT)).toEqual(["warning", "met"]);
  expect(judged("vl6011-180-22-12s")).toEqual(["met", "not-met"]);

  // Four MN5008 motors draw 134 A at full throttle.
  const system = LIFT_SYSTEMS.find(({ id }) => id === LIFT)!;
  const kit = HARDWARE.find(({ id }) => id === KIT)!;
  const supply = (maxA: number) =>
    liftChecks(
      system,
      { ...kit, battery: { ...kit.battery, maxA, pulseA: undefined } },
      10
    ).find(({ id }) => id === "lift-supply")?.finding;
  expect(supply(130)).toBe("not-met");
  expect(supply(140)).toBe("met");
});

test("hover thrust must exceed the weight, and twice the weight is recommended", () => {
  const system = LIFT_SYSTEMS.find(({ id }) => id === LIFT)!;
  const totalKg = 4 * system.test.thrustKg;
  const check = (ratio: number) =>
    liftChecks(system, null, totalKg / ratio).find(
      ({ id }) => id === "lift-thrust"
    )!;

  expect(check(0.8).finding).toBe("not-met");
  expect(check(1).finding).toBe("not-met");
  expect(check(1.5).finding).toBe("warning");
  expect(check(2).finding).toBe("met");
  expect(check(2.5).finding).toBe("met");

  // With tilting front motors, total thrust includes the front pair.
  const kit = HARDWARE.find(({ id }) => id === KIT)!;
  const tiltTotalKg = 2 * (system.test.thrustKg + kit.motor.testThrustG / 1000);
  const tiltCheck = (ratio: number) =>
    liftChecks(system, kit, tiltTotalKg / ratio, true).find(
      ({ id }) => id === "lift-thrust"
    )!;
  expect(tiltCheck(0.9).finding).toBe("not-met");
  expect(tiltCheck(1).finding).toBe("not-met");
  expect(tiltCheck(1.6).finding).toBe("warning");
  expect(tiltCheck(2).finding).toBe("met");
  expect(tiltCheck(2.4).finding).toBe("met");
});

test("a confirmed layout with all lift rotors aft of the CG fails hover balance", () => {
  const draft = draftOf(survey);
  const fails = () =>
    solved(draft).evidence.some(
      (item) => item.id === "hover-balance" && item.finding === "not-met"
    );
  expect(fails()).toBe(false);
  draft.choices["equipment.lift0.x"] = "450";
  draft.choices["equipment.lift2.x"] = "450";
  expect(fails()).toBe(true);
  expect(solved(draft).comparable).toBe(false);
});

test("VTOL layout adjusts H/X layout and independent front, rear and boom dimensions", async () => {
  const user = userEvent.setup();
  const study = testStudy({
    ...FLYING_WING,
    ...VTOL,
    hardwareId: KIT,
    [LIFT_ID]: LIFT,
  });
  const { rows } = renderDrones("/equipment", study);

  await user.click(await screen.findByRole("button", { name: "VTOL layout" }));
  expect(
    screen.getByRole("radiogroup", { name: "Cruise motors" })
  ).toBeVisible();

  const frontInput = screen.getByRole("textbox", { name: /^Front motors/ });
  const rearInput = screen.getByRole("textbox", { name: /^Rear motors/ });
  const boomInput = screen.getByRole("textbox", { name: /^Boom from centre/ });

  await user.clear(frontInput);
  await user.type(frontInput, "-200");
  await user.clear(rearInput);
  await user.type(rearInput, "900");
  await user.clear(boomInput);
  await user.type(boomInput, "450");

  await vi.waitFor(() => {
    const choices = rows.get(study.id)?.draft.choices;
    expect(choices?.["equipment.lift0.x"]).toBe("-200");
    expect(choices?.["equipment.lift2.x"]).toBe("-200");
    expect(choices?.["equipment.lift1.x"]).toBe("900");
    expect(choices?.["equipment.lift3.x"]).toBe("900");
    expect(choices?.["equipment.lift1.y"]).toBe("-450");
    expect(choices?.["equipment.lift3.y"]).toBe("450");
  });

  await user.click(
    screen.getByRole("button", { name: "Reset suggested positions" })
  );
  await vi.waitFor(() => {
    const choices = rows.get(study.id)?.draft.choices;
    expect(choices?.["equipment.lift0.x"]).toBeUndefined();
    expect(choices?.["equipment.lift1.y"]).toBeUndefined();
  });

  await user.click(screen.getByRole("button", { name: "X layout" }));
  await vi.waitFor(() =>
    expect(rows.get(study.id)?.draft.choices.liftLayout).toBe("x")
  );
});

test("choosing a lift motor saves it and warns below twice the weight", async () => {
  const user = userEvent.setup();
  const study = testStudy({ ...FLYING_WING, ...VTOL, hardwareId: KIT });
  const { rows } = renderDrones("/equipment", study);
  const select = await screen.findByLabelText("Lift motors");
  const offered = within(select)
    .getAllByRole("option")
    .map((option) => (option as HTMLOptionElement).value);
  expect(offered).toContain(LIFT);
  expect(offered).not.toContain("mn3508-580-14-4s");
  await user.selectOptions(select, LIFT);
  expect(
    await screen.findByText(/times the takeoff weight\. 2 is recommended\./)
  ).toBeVisible();
  await vi.waitFor(() =>
    expect(rows.get(study.id)?.draft.choices[LIFT_ID]).toBe(LIFT)
  );
});

test("switching to eight recommends a smaller set and waits for acceptance", async () => {
  const user = userEvent.setup();
  const study = testStudy(survey);
  const { rows } = renderDrones("/equipment", study);
  await user.click(await screen.findByRole("button", {name: "VTOL layout"}));
  expect(screen.queryByText("Eight-rotor sizing")).toBeNull();
  await user.click(screen.getByRole("button", {name: "Two per side"}));
  const apply = await screen.findByRole("button", {name: /Use 8 × 15″/});
  expect(rows.get(study.id)?.draft.choices[LIFT_ID]).toBe(LIFT);
  await user.click(apply);
  await vi.waitFor(() => {
    const choices = rows.get(study.id)?.draft.choices;
    expect(choices?.[LIFT_ID]).toBe("mn4006-380-15-6s");
    expect(choices?.hardwareId).toBe(KIT);
  });
  await user.click(screen.getByRole("button", {name: "One per side"}));
  expect(screen.queryByText("Eight-rotor sizing")).toBeNull();
});
