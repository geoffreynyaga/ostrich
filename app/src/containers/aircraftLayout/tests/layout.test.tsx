import { renderHook, act } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import type { ReactNode } from "react";
import * as a from "../../../domain/atoms";
import { loftPoint } from "../../../domain/layout/fuselage";
import {
  layoutInputsAtom,
  resolvedPlanformAtom,
} from "../../../domain/layoutInputs";
import { useLayout } from "../useLayout";

function setup(project = "falcon") {
  const store = createStore();
  const { result, unmount } = renderHook(() => useLayout(project), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <Provider store={store}>{children}</Provider>
    ),
  });
  const part = (id: string) =>
    result.current.sections.find((s) => s.id === id)!;
  const fill = (id: string, data: Record<string, string>) => {
    for (const [key, value] of Object.entries(data))
      act(() =>
        part(id)
          .fields.find((f) => f.id === key)!
          .set(value)
      );
  };
  return { store, result, part, fill, unmount };
}
test("a fuselage follows the chosen length and is left out while its width is blank", () => {
  const { store, result, part, fill } = setup();
  const run = (label: string) =>
    act(() =>
      part("body")
        .actions!.find((action) => action.label === label)!
        .run()
    );
  expect(result.current.scene).toEqual({ finish: null });
  act(() => store.set(layoutInputsAtom, { wFuselageFt: 4, dFsFt: 5 }));
  run("Set overall length");
  fill("body", { length: "8.1" });
  run("Apply length to design");
  expect(result.current.scene.body).toEqual({
    length: 8.1,
    width: 4 * 0.3048,
    depth: 5 * 0.3048,
  });
  fill("body", { wFuselageFt: "" });
  expect(store.get(layoutInputsAtom)).toEqual({ dFsFt: 5 });
  expect(result.current.scene.body).toBeUndefined();
});
test("a confirmed wing reacts to a different span and invalid rigging", () => {
  const { result, store, part, fill } = setup();
  act(() => {
    store.set(a.mtowLbAtom, 2500);
    store.set(a.aspectRatioAtom, 8.2);
    store.set(a.wingLoadingOverrideAtom, 15);
    store.set(a.taperRatioAtom, 0.6);
    store.set(a.wingIncidenceDegAtom, 1);
    store.set(a.thicknessToChordAtom, 0.13);
    store.set(a.sweepQuarterChordDegAtom, 0);
    store.set(a.wingDihedralDegAtom, 3);
    store.set(a.wingTwistDegAtom, -2);
    store.set(layoutInputsAtom, { leDistanceM: 2.1 });
  });
  const height = () => part("wing").fields.find((f) => f.id === "y")!;
  expect(result.current.scene.wing!.y).toBe(0);
  expect(height()).toMatchObject({ value: "0", estimate: true });
  act(() => height().set(height().value));
  expect(height()).toMatchObject({ value: "0", estimate: false });
  fill("wing", { y: "-.3" });
  const wing = result.current.scene.wing!;
  const plan = store.get(resolvedPlanformAtom)!;
  // Span over mean chord is the aspect ratio of 8.2, and one more rib closes it.
  expect(wing.ribs).toBe(9);
  expect(wing.reach * 2).toBeCloseTo(plan.span);
  act(() => store.set(a.aspectRatioAtom, 11.4));
  expect(result.current.scene.wing!.reach).toBeGreaterThan(wing.reach);
  act(() => store.set(a.wingTwistDegAtom, null));
  expect(result.current.scene.wing!.twist).toBe(-3);
  expect(part("wing").missing.map((m) => m.label)).toEqual([
    "twist (estimate -3 °)",
  ]);
  act(() => store.set(a.wingTwistDegAtom, 0));
  fill("wing", { y: " " });
  expect(result.current.scene.wing).toBeUndefined();
});
test("historical dimensions never size another model", () => {
  const { store, result, part, fill } = setup();
  act(() => {
    store.set(a.mtowLbAtom, 5200);
    store.set(a.engineCountAtom, 2);
    store.set(a.selectedEngineAtom, {
      number: 13,
      name: "O-320-D2J",
      ratedHp: 160,
      rpm: 2700,
    });
    store.set(a.propellerDiameterFtAtom, 6);
    store.set(a.hubDiameterRatioAtom, 0.13);
  });
  const owed = () => part("engines").missing.map((m) => m.label);
  expect(owed()).toEqual(["engine selection"]);
  act(() =>
    store.set(a.committedStagesAtom, (prev) => ({ ...prev, sref: true }))
  );
  expect(owed()).toEqual([]);
  fill("engines", { x: "1.3", y: "0", z: "2.1" });
  fill("prop", { blades: "2" });
  expect(result.current.scene.engines?.map((e) => e.at[2])).toEqual([
    -2.1, 2.1,
  ]);
  expect(result.current.scene.engines?.[0].size[0]).toBeCloseTo(0.73787);
  expect(result.current.scene.prop?.diameter).toBeCloseTo(1.8288);
  act(() =>
    store.set(a.selectedEngineAtom, {
      number: 12,
      name: "O-200-A",
      ratedHp: 100,
      rpm: 2750,
    })
  );
  expect(result.current.scene.engines?.[0].size[0]).toBeCloseTo(0.687);
  expect(
    part("engines").fields.find(({ label }) => /length/i.test(label))
  ).toMatchObject({ estimate: true });
});
test("a tyre size changed here holds the drag sheet back", () => {
  const { store, part, fill } = setup();
  act(() =>
    store.set(a.committedStagesAtom, (prev) => ({ ...prev, drag: true }))
  );
  act(() => store.set(a.mtowLbAtom, 5543));
  const shown = part("gear").fields.find((f) => f.id === "tyreWidthIn")!.value;
  fill("gear", { tyreWidthIn: shown });
  expect(store.get(a.committedStagesAtom).drag).toBe(true);

  fill("gear", { tyreWidthIn: "7" });
  expect(store.get(layoutInputsAtom)).toEqual({ tyreWidthIn: 7 });
  expect(store.get(a.committedStagesAtom).drag).toBe(false);
});
test("a row accepts individual offsets and rejects incomplete or impossible seats", () => {
  const { store, fill, result } = setup();
  act(() => {
    store.set(a.passengerCountAtom, 2);
    store.set(a.pilotCountAtom, 1);
  });
  fill("people", {
    x: "2",
    y: "-.2",
    height: ".88",
    across: "2",
    spacing: ".5",
    pitch: ".84",
  });
  expect(result.current.scene.people?.map((p) => p.at[2])).toEqual([
    -0.25, 0.25, 0,
  ]);
  fill("people", { "2X": ".1" });
  expect(result.current.scene.people?.[2].at[0]).toBeCloseTo(2.94);
  expect(
    result.current.sections
      .find((s) => s.id === "people")
      ?.notes.some((n) => n.includes("23.771"))
  ).toBe(true);
  fill("people", { across: "1.5" });
  expect(result.current.scene.people).toBeUndefined();
});
test("wing tank pairs follow wing sweep and dihedral while an odd centre tank stays at the root", () => {
  const { store, result, fill } = setup("swept-jet");
  act(() => {
    store.set(a.mtowLbAtom, 12000);
    store.set(a.aspectRatioAtom, 8);
    store.set(a.wingLoadingOverrideAtom, 40);
    store.set(a.taperRatioAtom, 0.4);
    store.set(a.wingIncidenceDegAtom, 0);
    store.set(a.thicknessToChordAtom, 0.12);
    store.set(a.sweepQuarterChordDegAtom, 18);
    store.set(a.wingDihedralDegAtom, 3);
    store.set(a.wingTwistDegAtom, 0);
    store.set(layoutInputsAtom, { leDistanceM: 4.5, nTanks: 3 });
  });
  fill("wing", { y: "-0.4" });
  fill("tanks", {
    x: "5.65",
    y: "-0.4",
    z: "2",
    length: "0.7",
    height: "0.12",
    width: "1.2",
  });
  const tanks = result.current.scene.tanks!;
  expect(tanks).toHaveLength(3);
  const dx = 2 * Math.tan((18 * Math.PI) / 180);
  const dy = 2 * Math.tan((3 * Math.PI) / 180);
  expect(tanks[0].at[0]).toBeCloseTo(5.65 + dx);
  expect(tanks[0].at[1]).toBeCloseTo(-0.4 + dy);
  expect(tanks[0].at[2]).toBe(-2);
  expect(tanks[1].at[0]).toBeCloseTo(5.65 + dx);
  expect(tanks[1].at[1]).toBeCloseTo(-0.4 + dy);
  expect(tanks[1].at[2]).toBe(2);
  expect(tanks[2].at).toEqual([5.65, -0.4, 0]);
  expect(result.current.warnings).toEqual([]);
});

test("a four-engine bomber gets a full-width fuselage, turbofan nacelles and no propeller, unlike a sailplane", () => {
  const { store, result, part, fill } = setup("bomber-quad");
  act(() => {
    store.set(a.aircraftTypeAtom, "Military_cargo_or_bomber");
    store.set(a.mtowLbAtom, 130000);
    store.set(a.aspectRatioAtom, 8.5);
    store.set(a.wingLoadingOverrideAtom, 110);
    store.set(a.taperRatioAtom, 0.35);
    store.set(a.wingIncidenceDegAtom, 2);
    store.set(a.thicknessToChordAtom, 0.11);
    store.set(a.sweepQuarterChordDegAtom, 32);
    store.set(a.wingDihedralDegAtom, 3);
    store.set(a.wingTwistDegAtom, -2);
    store.set(a.engineCountAtom, 4);
    store.set(a.selectedEngineAtom, {
      number: 29,
      name: "CFM56-7B24",
      ratedHp: 0,
      rpm: 0,
      engineType: "turbofan",
      thrustLbf: 24000,
      dryWeightLb: 5257,
    });
    store.set(a.committedStagesAtom, (prev) => ({ ...prev, sref: true }));
    store.set(layoutInputsAtom, { wFuselageFt: 10, dFsFt: 10, leDistanceM: 8 });
  });
  fill("wing", { y: "0.2" });
  fill("engines", { x: "9", y: "-0.9", z: "4.5", z2: "9.0" });

  const widthAt = (t: number) => {
    const body = result.current.scene.body!;
    return (2 * loftPoint(body, t, 0)[2]) / body.width;
  };
  expect(widthAt(0.64)).toBeCloseTo(1, 2);
  expect(result.current.scene.engines).toHaveLength(4);
  expect(result.current.scene.engines?.every((e) => e.kind === "turbofan")).toBe(
    true
  );
  // Raymer Eq. (10.5)–(10.6) sizing for 24,000 lbf turbofan: ~3.05 m long, ~1.91 m diameter.
  expect(result.current.scene.engines?.[0].size[0]).toBeCloseTo(3.05, 1);
  expect(result.current.scene.engines?.[0].size[1]).toBeCloseTo(1.91, 1);
  expect(part("prop").missing).toEqual([]);

  act(() => store.set(a.aircraftTypeAtom, "SailPlane_Unpowered"));
  expect(widthAt(0.64)).toBeCloseTo(0.28, 2);
});
