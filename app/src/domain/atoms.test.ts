import { createStore } from "jotai";

import {
  aircraftTypeAtom,
  aspectRatioAtom,
  cd0Atom,
  clMaxAtom,
  activateProjectAtom,
  crewedPropulsionAtom,
  createProjectAtom,
  deleteProjectAtom,
  engineCountAtom,
  inducedDragFactorAtom,
  installedPowerBhpAtom,
  ldMaxAtom,
  mtowLbAtom,
  oswaldEfficiencyAtom,
  powerLoadingAtom,
  powerPerEngineHpAtom,
  powerRequiredHpAtom,
  projectNameAtom,
  projectsAtom,
  propellerDiameterFtAtom,
  quantityStatusesAtom,
  selectedEngineAtom,
  sharedNumericQuantity,
  stallLimitWingLoadingAtom,
  stallSpeedKcasAtom,
  wingAreaM2Atom,
  wingLoadingAtom,
  wingLoadingOverrideAtom,
  wingspanFtAtom,
} from "./atoms";

const store = () => createStore();

test("wing, drag and power follow the choices behind them and match the parity case", () => {
  const s = store();
  s.set(mtowLbAtom, 5850);
  s.set(aspectRatioAtom, 7.8);
  s.set(cd0Atom, 0.02521994401080592);
  s.set(oswaldEfficiencyAtom, 0.7555260492234778);
  s.set(clMaxAtom, 1.8);
  s.set(stallSpeedKcasAtom, 61);
  s.set(powerLoadingAtom, 11.5);
  s.set(engineCountAtom, 2);

  expect(s.get(inducedDragFactorAtom)).toBeCloseTo(0.05401396789574059, 12);
  expect(s.get(ldMaxAtom)).toBeCloseTo(13.547055321266033, 10);
  expect(s.get(stallLimitWingLoadingAtom)).toBeCloseTo(22.691275793164802, 12);
  expect(s.get(wingAreaM2Atom)).toBeCloseTo(23.951178858082848, 10);
  expect(s.get(powerRequiredHpAtom)).toBeCloseTo(508.69565217391306, 10);
  expect(s.get(powerPerEngineHpAtom)).toBeCloseTo(254.34782608695653, 10);

  // Installed power comes from the chosen engine, never from the requirement.
  expect(s.get(installedPowerBhpAtom)).toBe(0);
  s.set(selectedEngineAtom, {
    number: 1,
    name: "Lycoming IO-360-A4M",
    ratedHp: 180,
    rpm: 2700,
  });
  expect(s.get(installedPowerBhpAtom)).toBe(360);

  // A placed design point leaves the stall limit where it was.
  s.set(wingLoadingOverrideAtom, 20);
  s.set(aspectRatioAtom, 10);
  expect(s.get(wingLoadingAtom)).toBe(20);
  expect(s.get(stallLimitWingLoadingAtom)).toBeCloseTo(22.691275793164802, 12);
  expect(s.get(wingspanFtAtom)).toBeCloseTo(Math.sqrt((5850 / 20) * 10), 5);
  expect(s.get(ldMaxAtom)).toBeCloseTo(15.339019620555868, 10);
  expect(s.get(powerRequiredHpAtom)).toBeCloseTo(508.69565217391306, 10);
});

test("a shared value counts as confirmed only once someone sets it", () => {
  const s = store();
  const diameter = () =>
    sharedNumericQuantity(
      s.get(quantityStatusesAtom),
      "propellerDiameterFt",
      s.get(propellerDiameterFtAtom)
    );
  expect(diameter()).toEqual({ status: "unresolved", value: null });
  s.set(propellerDiameterFtAtom, 6.5);
  expect(diameter()).toEqual({ status: "confirmed", value: 6.5 });
  // Saved before statuses existed.
  expect(sharedNumericQuantity({}, "legacyQuantity", 12)).toEqual({
    status: "provisional",
    value: 12,
  });
});

describe("project deletion", () => {
  it("isolates electric drafts by project ID and discards deleted designs", () => {
    const s = store();
    const project = { name: "Twin", aircraftType: "GA_Single" } as const;
    const first = s.set(createProjectAtom, project);
    s.set(crewedPropulsionAtom, {
      electric: true,
      fields: { batteryKg: "210" },
    });
    s.set(createProjectAtom, project);
    expect(s.get(crewedPropulsionAtom).electric).toBe(false);
    s.set(activateProjectAtom, first.id);
    expect(s.get(crewedPropulsionAtom).fields.batteryKg).toBe("210");
    s.set(deleteProjectAtom, first.id);
    s.set(createProjectAtom, project);
    expect(s.get(crewedPropulsionAtom).fields).toEqual({});
  });

  it("removes the project, clears its saved layout, and activates a remaining project until none is left", () => {
    const s = store();
    const first = s.set(createProjectAtom, {
      name: "Kestrel",
      aircraftType: "GA_Single",
    });
    const second = s.set(createProjectAtom, {
      name: "Rift Glider",
      aircraftType: "SailPlane_Unpowered",
    });
    window.localStorage.setItem(
      `design:layout:v1:${second.id}`,
      JSON.stringify({ finish: "metal" })
    );

    s.set(deleteProjectAtom, second.id);

    expect(s.get(projectsAtom).map(({ id }) => id)).toEqual([first.id]);
    expect(s.get(projectNameAtom)).toBe("Kestrel");
    expect(s.get(aircraftTypeAtom)).toBe("GA_Single");
    expect(window.localStorage.getItem(`design:layout:v1:${second.id}`)).toBeNull();

    s.set(deleteProjectAtom, first.id);
    expect(s.get(projectsAtom)).toEqual([]);
    expect(s.get(projectNameAtom)).toBe("");
  });
});
