import { appendFileSync } from "node:fs";
import { controlAnalysis } from "../model/controls";
import { geometryOf } from "../model/designFields";
import { DESIGNS } from "../model/designs";
import { evaluate } from "../model/evaluate";
import { benchFigureOfMerit, selectedLift } from "../model/liftSystem";
import { resizeToMission } from "../model/resize";
import { startsOf } from "../model/starts";
import { createStudy, type Draft } from "../model/study";

// Only project choices enter these surveys. As in the crewed aircraft proofs,
// the solver supplies the design point and we check it by a separate calculation.
const profiles: { name: string; choices: Draft["choices"] }[] = [
  { name: "10 km each way, 1 kg", choices: {} },
  { name: "40 km each way, 1 kg", choices: { outboundKm: "40" } },
  { name: "10 km each way, 6 kg", choices: { payloadMass: "6" } },
  {
    name: "50 min endurance, 1 kg",
    choices: { requiredTime: "50", timeUnit: "min", timeMeasure: "endurance" },
  },
  {
    name: "Two panels, 1 kg",
    choices: { outline: "cranked", breakShare: "50", outerSweep: "15" },
  },
];

function survey(choices: Draft["choices"]) {
  const reference = createStudy("Mugin EV350 survey", {
    ...DESIGNS.find(({ id }) => id === "mugin-ev350")!.choices,
    role: "survey",
    profile: "return",
    payloadMass: "1",
    outboundKm: "10",
  }).draft;
  const mission = resizeToMission(reference, startsOf(reference));
  const starts = startsOf({
    ...mission,
    choices: { ...mission.choices, ...choices },
  });
  const { preview } = starts;
  const result = evaluate(preview);
  const lift = selectedLift(preview);
  if (starts.missionStatus !== "ok" || result.status !== "ok" || !lift)
    throw new Error("Survey sizing did not close with a lift system");
  return { preview, result, lift, geometry: geometryOf(preview), starts };
}

// Gundlach, Designing Unmanned Aircraft Systems, Fig. 4.6 and Eqs. 4.5,
// 4.7, 4.26–4.30. Use projected semispans and area-weighted panel MACs.
// Compute x from the spanwise centroid and the leading-edge sweep angle.
function planform(c: Draft["choices"]) {
  const span = Number(c.span);
  const half = span / 2;
  const split = (half * Number(c.breakShare)) / 100;
  const root = Number(c.rootChord),
    tip = Number(c.tipChord),
    middle = Number(c.breakChord);
  const panels =
    c.outline === "cranked"
      ? [
          [split, root, middle, Number(c.sweep)],
          [half - split, middle, tip, Number(c.outerSweep)],
        ]
      : [[half, root, tip, Number(c.sweep)]];
  let area = 0,
    weightedMac = 0,
    weightedX = 0,
    x = 0;
  for (const [width, a, b, sweep] of panels) {
    const bothSides = width * (a + b);
    const mac = (2 / 3) * (a + b - (a * b) / (a + b));
    const slope = Math.tan((sweep * Math.PI) / 180);
    const centre = ((width / 3) * (a + 2 * b)) / (a + b);
    area += bothSides;
    weightedMac += bothSides * mac;
    weightedX += bothSides * (x + slope * centre);
    x += width * slope;
  }
  return { area, span, mac: weightedMac / area, x: weightedX / area };
}

const summary = [
  "### Mugin EV350 mission sizing",
  "",
  "Gundlach, Designing Unmanned Aircraft Systems, Eqs. 3.18, 4.5–4.7, 4.26–4.30 and 8.10. Keane, Sóbester and Scanlan, Small Unmanned Fixed-wing Aircraft Design, §4.9 and chapter 11.",
  "",
  "Each pair shows the app result followed by the independent calculation at the same design point. The wing sizing target uses launch speed and mass before rounding. The mass check uses the app’s phase loads.",
  "",
  "| Survey | Mass (kg) | Wing / lift target (m²) | MAC (m) | Horizontal volume | Vertical volume | Hover (W) |",
  "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
];
const pair = (actual: number, expected: number) =>
  [actual, expected].map((v) => v.toFixed(4)).join(" / ");
afterAll(() => {
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      summary.join("\n") + "\n\n"
    );
});

describe.each(profiles)("$name", ({ name, choices }) => {
  const { preview, result, lift, geometry, starts } = survey(choices);
  const c = preview.choices;
  const { area, span, mac, x } = planform(c);
  const fraction = (key: string) => Number(c[key]) / 100;
  const rho = 1.225;
  // Match the study’s published 32.174 ft/s² in SI units.
  const g = 32.174 * 0.3048;

  // Gundlach Eq. 8.10. Calculate one rotor at a time, then sum electrical
  // loads. Bench efficiency assumptions belong to the app, not the book.
  const disc = Math.PI * (lift.propDiameterMm / 2000) ** 2;
  const ideal = (thrustN: number) => thrustN ** 1.5 / Math.sqrt(2 * rho * disc);
  const fm =
    ideal(lift.test.thrustKg * g) /
    (lift.test.volts * lift.test.amps * 0.95 * 0.98);
  const drive = fraction("motorEfficiency") * fraction("controllerEfficiency");
  const hoverW =
    (4 * ideal((result.takeoffKg * g) / 4)) /
      (Math.round(fm * 100) / 100) /
      drive +
    Number(c.auxiliaryPower);
  const hoverWh =
    (hoverW * Number(c.hoverTimeS)) / 3600 / fraction("packEfficiency");

  // Gundlach Eq. 3.18. Move the battery to the numerator once its mass
  // is known from the phase loads. Lift assemblies are fixed hardware.
  const { phases } = result.energy.packs[0];
  const drawnWh = phases.reduce(
    (sum, p) => sum + p.levelWh + p.climbWh + p.auxiliaryWh,
    hoverWh
  );
  const available =
    Number(c.specificEnergy) *
    fraction("usableShare") *
    (1 - fraction("reserveShare"));
  const battery = Math.max(
    drawnWh / available,
    Math.max(...phases.map((p) => p.peakW)) / Number(c.packPower)
  );
  const fixed =
    Number(c.payloadMass) + Number(c.avionicsMass) + 4 * lift.kg + battery;
  const mass =
    fixed /
    (1 -
      fraction("structureShare") -
      fraction("subsystemsShare") -
      fraction("propulsionShare"));

  // Keane, Sóbester and Scanlan, Small Unmanned Fixed-wing Aircraft
  // Design §4.9. These surveys have unswept rectangular tail surfaces.
  const volume = (surface: string, reference: number) => {
    const chord = Number(c[surface + "Root"]);
    const arm = Number(c[surface + "Position"]) + chord / 4 - (x + mac / 4);
    return (Number(c[surface + "Span"]) * chord * arm) / (area * reference);
  };
  const horizontal = volume("tailplane", mac),
    vertical = volume("fin", span);

  test("Gundlach 3.18 balances takeoff mass with the mission energy budget", () => {
    expect(result.energy.packs).toHaveLength(1);
    expect(result.batteryKg).toBeCloseTo(battery, 5);
    expect(result.takeoffKg).toBeCloseTo(mass, 5);
    expect(starts.loadedKg).toBeCloseTo(mass, 5);
  });

  test("Gundlach 4.5–4.7 and 4.26–4.30 recover projected area, aspect ratio and MAC", () => {
    expect(geometry.wing!.stations).toHaveLength(
      choices.outline === "cranked" ? 3 : 2
    );
    expect(geometry.areaM2).toBeCloseTo(area, 10);
    expect(geometry.aspectRatio).toBeCloseTo(span ** 2 / area, 10);
    expect(geometry.mac!.chord).toBeCloseTo(mac, 10);
    expect(geometry.mac!.x).toBeCloseTo(x, 10);
  });

  // Keane et al., chapter 11, steps 3 and 6. Size the wing from lift at
  // the limiting speed. Launch margin and rounding allowance are app choices.
  const target = Number(c.launchSpeed) / 3.6 / 1.1;
  const targetArea =
    (1.01 * mass * g) / (0.5 * rho * target ** 2 * Number(c.maxLift));
  test("Keane chapter 11 sizes the wing from the selected launch speed", () => {
    expect(Number(c.launchElevation)).toBe(0);
    const stall = Math.sqrt((2 * mass * g) / (rho * area * Number(c.maxLift)));
    expect(result.stallKmh).toBeCloseTo(3.6 * stall, 3);
    // Three-figure geometry and a 0.1% mass iteration stopping criterion.
    expect(Math.abs(area / targetArea - 1)).toBeLessThan(0.006);
    expect(Math.abs(span ** 2 / area - 9)).toBeLessThan(0.08);
  });

  test("Keane §4.9 recovers both tail volumes from quarter-chord distances", () => {
    const controls = controlAnalysis(preview);
    if (controls.status !== "ok") throw new Error(controls.message);
    expect(controls.horizontalTailVolume).toBeCloseTo(horizontal, 10);
    expect(controls.verticalTailVolume).toBeCloseTo(vertical, 10);
    expect(horizontal).toBeCloseTo(0.5, 2);
    expect(vertical).toBeCloseTo(0.04, 3);
    summary.push(
      "| " +
        [
          name,
          pair(result.takeoffKg, mass),
          pair(geometry.areaM2!, targetArea),
          pair(geometry.mac!.chord, mac),
          pair(controls.horizontalTailVolume!, horizontal),
          pair(controls.verticalTailVolume!, vertical),
          pair(result.energy.hoverW!, hoverW),
        ].join(" | ") +
        " |"
    );
  });

  test("Gundlach 8.10 recovers bench merit, hover power and battery energy", () => {
    expect(benchFigureOfMerit(lift)).toBeCloseTo(fm, 5);
    expect(Number(c.hoverFm)).toBe(Math.round(100 * fm));
    expect(result.energy.hoverW).toBeCloseTo(hoverW, 7);
    expect(result.energy.hoverWh).toBeCloseTo(hoverWh, 7);
    expect(4 * lift.test.thrustKg).toBeGreaterThanOrEqual(2 * mass);
  });
});
