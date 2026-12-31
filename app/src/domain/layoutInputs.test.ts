import { createStore } from "jotai";

import {
  clearLayoutInputsAtom,
  LAYOUT_INPUT_KEYS,
  layoutInputsAtom,
  type LayoutInputKey,
  parseLayoutInputText,
  setLayoutInputAtom,
  WEIGHTS_LAYOUT_INPUT_KEYS,
} from "./layoutInputs";

describe("layoutInputs domain module", () => {
  it("accepts only physical sizes, a datum at or behind the nose and whole tanks", () => {
    const accepts = (key: LayoutInputKey, text: string) =>
      parseLayoutInputText(key, text).ok;
    for (const key of LAYOUT_INPUT_KEYS) {
      expect(accepts(key, "  "), key).toBe(false);
      expect(accepts(key, "-1"), key).toBe(false);
      expect(accepts(key, "0"), key).toBe(key === "leDistanceM");
      expect(accepts(key, "2.5"), key).toBe(key !== "nTanks");
      expect(parseLayoutInputText(key, "2")).toEqual({ ok: true, value: 2 });
    }
  });

  it("omits unknown, invalid, or non-numeric entries from layoutInputsAtom", () => {
    window.localStorage.setItem(
      "design:layoutInputs:v1",
      JSON.stringify({
        wFuselageFt: 4.5,
        dFsFt: -2,
        lMainGearIn: 0,
        lNoseGearIn: 24,
        leDistanceM: 0,
        nTanks: 1.5,
        tyreWidthIn: "8",
        tyreDiameterIn: 16,
        unknownKey: 99,
      })
    );

    const store = createStore();
    const unsub = store.sub(layoutInputsAtom, () => {});
    try {
      expect(store.get(layoutInputsAtom)).toEqual({
        wFuselageFt: 4.5,
        lNoseGearIn: 24,
        leDistanceM: 0,
        tyreDiameterIn: 16,
      });
    } finally {
      unsub();
    }
  });

  it("drops invalid writes and clears one sheet without touching the other", () => {
    const store = createStore();
    store.set(layoutInputsAtom, {
      wFuselageFt: 3.9,
      nTanks: 2,
      tyreWidthIn: 6.5,
      tyreDiameterIn: -1,
    });
    store.set(setLayoutInputAtom, { key: "dFsFt", value: 4.8 });
    store.set(setLayoutInputAtom, { key: "nTanks", value: 0 });
    expect(store.get(layoutInputsAtom)).toEqual({
      wFuselageFt: 3.9,
      dFsFt: 4.8,
      tyreWidthIn: 6.5,
    });

    store.set(clearLayoutInputsAtom, WEIGHTS_LAYOUT_INPUT_KEYS);
    expect(store.get(layoutInputsAtom)).toEqual({ tyreWidthIn: 6.5 });
  });
});
