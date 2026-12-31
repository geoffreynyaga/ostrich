import {
  computeDragBuildupGuide,
  computeStabilityGuide,
  computeTailSizingGuide,
  computeVnGuideEnvelope,
  computeVtolHoverGuide,
  DRAG_PRESETS,
  STABILITY_PRESETS,
  TAIL_PRESETS,
  VN_PRESETS,
  VTOL_HOVER_PRESETS,
} from "./guideCompute";

// Expected values are hand calculations from the cited equations, not program output.

test("flight envelope speeds and gust loads, FAR 23.333 to 23.341", () => {
  const ga = computeVnGuideEnvelope(VN_PRESETS.ga.inputs)!;
  expect(ga.vsMps).toBeCloseTo(27.53, 2);
  expect(ga.vaMps).toBeCloseTo(53.66, 2);
  expect(ga.vdMps).toBeCloseTo(86.8, 2);
  expect(ga.gustAlleviationKg).toBeCloseTo(0.6639, 4);
  expect(ga.nGustVcPos).toBeCloseTo(3.655, 3);
  expect(ga.nGustVdPos).toBeCloseTo(2.859, 3);
  expect(ga.ultimateLoadFactor).toBeCloseTo(5.7, 6);
  expect(ga.manoeuvreCurve.at(-1)).toMatchObject({ upperN: 3.8, lowerN: -1.52 });
  expect(ga.manoeuvreCurve.at(-1)!.speedMps).toBeCloseTo(86.8, 2);
});

test("component drag, Raymer Eqs. 12.27 to 12.31", () => {
  const ga = computeDragBuildupGuide(DRAG_PRESETS.ga.inputs)!;
  const cd0 = Object.fromEntries(ga.items.map((item) => [item.id, item.cd0]));
  expect(cd0.wing).toBeCloseTo(0.007926, 5);
  expect(cd0.fuselage).toBeCloseTo(0.004711, 5);
  expect(cd0.empennage).toBeCloseTo(0.002178, 5);
  expect(cd0["landing-gear"]).toBeCloseTo(0.014519, 6);
  expect(ga.totalCd0).toBeCloseTo(0.03139, 4);
});

test("tail arm of least wetted area for one cone and for two booms, Gudmundsson Eq. 11-56", () => {
  const ga = computeTailSizingGuide(TAIL_PRESETS.ga.inputs)!;
  expect(ga.optimumArmM).toBeCloseTo(4.383, 3);
  expect(ga.horizontal.area).toBeCloseTo(3.881, 3);
  expect(ga.vertical.area).toBeCloseTo(1.626, 3);
  expect(ga.veeAreaM2).toBeCloseTo(5.508, 3);
  expect(ga.veeDihedralDeg).toBeCloseTo(32.92, 2);

  const { inputs } = TAIL_PRESETS.uav;
  const twin = computeTailSizingGuide(inputs)!;
  expect(twin.optimumArmM).toBeCloseTo(1.399, 3);
  expect(twin.wettedAreaM2).toBeCloseTo(0.457, 3);
  const single = computeTailSizingGuide({ ...inputs, twinBoom: false })!;
  expect(single.optimumArmM).toBeCloseTo(1.978, 3);
});

test("hover power from actuator disc theory rises with altitude", () => {
  const { inputs } = VTOL_HOVER_PRESETS.survey;
  const low = computeVtolHoverGuide(inputs)!;
  expect(low.idealPowerW).toBeCloseTo(426.6, 1);
  expect(low.shaftPowerW).toBeCloseTo(627.4, 1);
  expect(low.electricalBusPowerW).toBeCloseTo(829.3, 1);
  const high = computeVtolHoverGuide({ ...inputs, altitudeM: 2500 })!;
  expect(high.electricalBusPowerW).toBeGreaterThan(low.electricalBusPowerW);
});

test("moving the centre of gravity behind the neutral point makes the aircraft unstable", () => {
  // Neutral point at 45.03% of the mean chord, Gudmundsson Eq. 11-26.
  const ahead = computeStabilityGuide(STABILITY_PRESETS.gaStable.inputs)!;
  expect(ahead.staticMarginPct).toBeCloseTo(17.03, 2);
  expect(ahead.status).toBe("stable");
  expect(ahead.modes.every(({ stable }) => stable)).toBe(true);
  const behind = computeStabilityGuide(STABILITY_PRESETS.gaAft.inputs)!;
  expect(behind.staticMarginPct).toBeCloseTo(-2.97, 2);
  expect(behind.status).toBe("unstable");
  expect(behind.modes.some(({ stable }) => !stable)).toBe(true);
});
