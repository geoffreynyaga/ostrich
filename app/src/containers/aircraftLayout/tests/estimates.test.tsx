import { act, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import * as a from "../../../domain/atoms";
import { landingGear } from "../../../domain/landingGear";
import { layoutInputsAtom } from "../../../domain/layoutInputs";
import { PartSection } from "../PartSection";
import { useLayout } from "../useLayout";

interface Design {
  type: string;
  mtow: number;
  loading: number;
  width: number;
  depth: number;
  leading: number;
  engines?: number;
  engine: a.SelectedEngine;
  people: [number, number];
}
const single: Design = {
  type: "GA_Single",
  mtow: 2500,
  loading: 15,
  width: 4,
  depth: 5,
  leading: 1.9,
  engines: 1,
  engine: { number: 14, name: "IO-360-A4M", ratedHp: 180, rpm: 2700 },
  people: [1, 3],
};
const twin: Design = {
  type: "GA_Twin",
  mtow: 5200,
  loading: 26,
  width: 4.4,
  depth: 5.2,
  leading: 2.6,
  engines: 2,
  engine: { number: 4, name: "IO-540-D", ratedHp: 260, rpm: 2700 },
  people: [2, 4],
};
const turboprop: Design = {
  type: "Twin_Turboprop",
  mtow: 12500,
  loading: 41,
  width: 5.2,
  depth: 5.8,
  leading: 4.3,
  engines: 2,
  engine: { number: 21, name: "PT6A-42", ratedHp: 850, rpm: 2200 },
  people: [2, 7],
};

function open(design: Design) {
  const store = createStore();
  const { result } = renderHook(() => useLayout("estimates"), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <Provider store={store}>{children}</Provider>
    ),
  });
  act(() => {
    store.set(a.aircraftTypeAtom, design.type);
    store.set(a.mtowLbAtom, design.mtow);
    store.set(a.fuelFractionAtom, 0.15);
    store.set(a.aspectRatioAtom, 7.5);
    store.set(a.wingLoadingOverrideAtom, design.loading);
    store.set(a.taperRatioAtom, 0.6);
    store.set(a.wingIncidenceDegAtom, 1);
    store.set(a.thicknessToChordAtom, 0.14);
    store.set(a.sweepQuarterChordDegAtom, 0);
    store.set(a.wingDihedralDegAtom, 3);
    store.set(a.wingTwistDegAtom, -2);
    store.set(a.pilotCountAtom, design.people[0]);
    store.set(a.passengerCountAtom, design.people[1]);
    if (design.engines !== undefined)
      store.set(a.engineCountAtom, design.engines);
    store.set(a.selectedEngineAtom, design.engine);
    store.set(a.hubDiameterRatioAtom, 0.13);
    store.set(a.committedStagesAtom, (now) => ({ ...now, sref: true }));
    store.set(layoutInputsAtom, {
      wFuselageFt: design.width,
      dFsFt: design.depth,
      leDistanceM: design.leading,
    });
  });
  const part = (id: string) => result.current.sections.find((s) => s.id === id)!;
  const field = (id: string, key: string) =>
    part(id).fields.find((f) => f.id === key)!;
  return { store, result, part, field };
}

test.each([single, twin, turboprop])(
  "every part of a $type is drawn from estimates that wait to be confirmed",
  (design) => {
    const { result } = open(design);
    expect(result.current.sections.filter((s) => !s.ready)).toEqual([]);
    for (const { fields } of result.current.sections)
      for (const item of fields)
        expect(item.estimate).toBe(!item.hint.startsWith("Optional"));
    expect(result.current.warnings).toEqual([]);
  }
);

test("a GA twin confirmed without an engine count entry has two wing engines", () => {
  const { store, result } = open({ ...twin, engines: undefined });
  act(() => store.set(a.confirmQuantitiesAtom, ["engineCount"]));
  const { body, engines } = result.current.scene;
  expect(engines).toHaveLength(2);
  const [left, right] = engines!.map((engine) => engine.at[2]);
  expect(left).toBe(-right);
  expect(right).toBeGreaterThan(body!.width / 2);
});

test("a saved nose engine position is kept and reported when a second engine is added", () => {
  const { store, result, field } = open({ ...twin, engines: 1 });
  const keys = ["x", "y"];
  const nose = keys.map((key) => field("engines", key).value);
  keys.forEach((key, i) => act(() => field("engines", key).set(nose[i])));
  expect(result.current.warnings).toEqual([]);

  act(() => store.set(a.engineCountAtom, 2));
  expect(keys.map((key) => field("engines", key).value)).toEqual(nose);
  expect(result.current.scene.engines!.map(({ at }) => at[0])).toEqual([0, 0]);
  const { warnings } = result.current;
  expect(warnings).toHaveLength(2);

  keys.forEach((key) => act(() => field("engines", key).restore!()));
  keys.forEach((key, i) => {
    const { label, value, estimate } = field("engines", key);
    expect(estimate).toBe(true);
    expect(warnings[i]).toContain(`${label} is saved at the nose, ${nose[i]} m.`);
    expect(warnings[i]).toContain(`The wing estimate is ${value} m.`);
  });
  const { engines, wing } = result.current.scene;
  for (const { at } of engines!) {
    expect(at[0]).toBeGreaterThan(0);
    expect(at[0]).toBeLessThan(wing!.x);
  }
  expect(result.current.warnings).toEqual([]);
});

test("a chosen engine position away from the nose is not reported", () => {
  const { result, field } = open(twin);
  act(() => field("engines", "x").set("1.1"));
  expect(result.current.warnings).toEqual([]);
});

test("estimated gear meets the tipback, overturn and nose load limits", () => {
  for (const design of [single, twin, turboprop]) {
    const { result } = open(design);
    const { gear, wing } = result.current.scene;
    const mean = (wing!.reach * (1 + 2 * wing!.taper)) / (3 * (1 + wing!.taper));
    const cg =
      wing!.x +
      wing!.root / 4 +
      mean * Math.tan((wing!.sweep * Math.PI) / 180);
    const checked = landingGear({
      layout: "tricycle",
      weightLb: design.mtow,
      mainOffsetFt: gear!.main - cg,
      auxiliaryOffsetFt: cg - gear!.nose,
      cgHeightFt: gear!.diameter / 2 - gear!.axle,
      trackFt: gear!.track,
      brakingG: 0,
      requiredPitchDeg: 14.9,
      maxTurnoverDeg: 63.1,
    });
    expect(checked.pitchClearance).toBe(true);
    expect(checked.turnoverOk).toBe(true);
    expect(checked.auxiliaryFraction).toBeGreaterThan(0.08);
    expect(checked.auxiliaryFraction).toBeLessThanOrEqual(0.201);
  }
});

test("wing tanks hold the mission fuel", () => {
  const { store, result } = open(single);
  const litres = store.get(a.fuelGallonsAtom) * 3.785411784;
  const volume = result.current.scene.tanks!.reduce(
    (sum, { size: [l, h, w] }) => sum + l * h * w * 1000,
    0
  );
  expect(volume).toBeGreaterThanOrEqual(litres);
  expect(volume).toBeLessThan(litres * 1.15);
});

test("estimates follow the design until a value is confirmed or typed", () => {
  const { store, result, field } = open(single);
  const before = field("tail", "x").value;
  act(() => store.set(layoutInputsAtom, (now) => ({ ...now, leDistanceM: 2.2 })));
  expect(Number(field("tail", "x").value)).toBeCloseTo(Number(before) + 0.3, 2);

  const held = field("tail", "x").value;
  act(() => field("tail", "x").set(held));
  act(() => store.set(layoutInputsAtom, (now) => ({ ...now, leDistanceM: 1.9 })));
  expect(field("tail", "x")).toMatchObject({ value: held, estimate: false });

  act(() => field("tail", "x").set(""));
  expect(result.current.scene.tail).toBeUndefined();
  act(() => field("tail", "x").restore!());
  expect(field("tail", "x")).toMatchObject({ value: before, estimate: true });
});

test("one click keeps every estimate of a part and leaves the other parts alone", async () => {
  const { result, part } = open(turboprop);
  const values = (id: string) =>
    part(id).fields.map(({ id: key, value, estimate }) => ({
      key,
      value,
      estimate,
    }));
  const shown = values("engines");
  const others = () =>
    result.current.sections
      .map(({ id }) => id)
      .filter((id) => id !== "engines")
      .map((id) => [id, values(id)]);
  const before = others();
  const engines = () => (
    <PartSection section={part("engines")} open onToggle={() => {}} />
  );
  const { rerender } = render(engines());

  await userEvent.click(
    screen.getByRole("button", { name: `Confirm all ${shown.length}` })
  );
  expect(shown.length).toBeGreaterThan(2);
  expect(values("engines")).toEqual(
    shown.map((item) => ({ ...item, estimate: false }))
  );
  expect(others()).toEqual(before);

  rerender(engines());
  expect(screen.queryByRole("button", { name: /^Confirm/ })).toBeNull();
});

test("a turbofan gets no piston engine or propeller estimate", () => {
  const { result, field } = open({
    ...twin,
    type: "Jet_Transport",
    engine: { number: 26, name: "FJ44-4A", ratedHp: 0, rpm: 0 },
  });
  expect(field("engines", "FJ44-4ALength").value).toBe("");
  expect(result.current.scene.engines).toBeUndefined();
  expect(result.current.scene.prop).toBeUndefined();
  expect(result.current.scene.gear).toBeDefined();
});
