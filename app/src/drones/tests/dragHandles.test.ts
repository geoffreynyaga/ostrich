import { dragHandles } from "../model/dragHandles";
import { geometryOf } from "../model/designFields";
import { DESIGNS } from "../model/designs";
import { toggleLock, writeChoices } from "../model/fields";
import type { Draft } from "../model/study";
import { testStudy } from "./renderDrones";

const { choices } = DESIGNS.find(({ id }) => id === "vtol-survey")!;
const draftOf = (changes: Record<string, string> = {}) =>
  writeChoices(testStudy(choices).draft, changes);

const THREE = {
  outline: "three",
  breakShare: "40",
  breakChord: "0.3",
  outerSweep: "5",
  break2Share: "80",
  break2Chord: "0.25",
  panel3Sweep: "20",
  panel3Dihedral: "15",
};

const handlesOf = (draft: Draft) => dragHandles(draft, geometryOf(draft));

/** Every direction every handle can move, for a few kinds of aircraft. */
const CASES = [
  ["plain wing", {}],
  ["three panels", THREE],
  ["canard", { layout: "canard", foreplanePosition: "0.4" }],
  ["V-tail", { tail: "v", vTailPosition: "0.9", vTailAngle: "40" }],
  ["inverted U", { tail: "inverted-u", boomFinPosition: "0.9" }],
  ["inverted V", { tail: "inverted-v", vTailPosition: "0.9", vTailAngle: "40" }],
] as const;
const TAILS = {
  boomSpacing: "0.8",
  boomFinSpan: "0.25",
  boomFinRoot: "0.2",
  boomFinTip: "0.15",
  boomFinSweep: "10",
  vTailSpan: "0.8",
  vTailRoot: "0.2",
  vTailTip: "0.15",
  vTailSweep: "10",
  foreplaneSpan: "0.8",
  foreplaneRoot: "0.2",
  foreplaneTip: "0.15",
  foreplaneSweep: "5",
};

test.each(CASES)("each handle of a %s follows the pointer", (_, changes) => {
  const draft = draftOf({ ...TAILS, ...changes });
  const handles = handlesOf(draft);
  expect(handles.length).toBeGreaterThan(3);
  for (const { id, at, axes } of handles)
    for (const { along, label, to } of axes) {
      const moved = handlesOf(writeChoices(draft, to(0.02))).find(
        (handle) => handle.id === id
      )!;
      const index = "xyz".indexOf(along);
      const about = [id, label, moved.at[index] - at[index]];
      // Entries are rounded, so the handle lands within a few millimetres.
      expect(about).toEqual([id, label, expect.closeTo(0.02, 2)]);
      expect(Math.abs(moved.at[index] - at[index] - 0.02)).toBeLessThan(0.003);
    }
});

test("a break cannot be dragged past the next one or the tip", () => {
  const draft = draftOf(THREE);
  const axis = (id: string) =>
    handlesOf(draft)
      .find((handle) => handle.id === id)!
      .axes.find(({ along }) => along === "y")!;
  expect(axis("wing-front-1").to(9)).toEqual({ breakShare: "79" });
  expect(axis("wing-front-2").to(-9)).toEqual({ break2Share: "41" });
  expect(axis("wing-front-2").to(9)).toEqual({ break2Share: "99" });
  for (const metres of [-9, 9])
    for (const { axes } of handlesOf(draft))
      for (const { to } of axes)
        expect(
          geometryOf(writeChoices(draft, to(metres))).wing
        ).not.toBeNull();
});

test("a locked entry has no handle", () => {
  const draft = toggleLock(toggleLock(draftOf(), "span"), "tipChord");
  const handles = handlesOf(draft);
  expect(handles.some(({ id }) => id === "wing-rear-1")).toBe(false);
  expect(
    handles.find(({ id }) => id === "wing-front-1")!.axes.map((a) => a.along)
  ).toEqual(["x", "z"]);
});

test("the fin moves with the tailplane", () => {
  const { axes } = handlesOf(draftOf()).find(
    ({ id }) => id === "tailplane-position"
  )!;
  const changes = axes[0].to(0.1);
  expect(Object.keys(changes)).toEqual(["tailplanePosition", "finPosition"]);
});
