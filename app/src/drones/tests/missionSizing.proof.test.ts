import { controlAnalysis } from "../model/controls";
import { geometryOf } from "../model/designFields";
import { DESIGNS } from "../model/designs";
import { meanChord, sideArea, stationsOf } from "../model/geometry";
import {
  benchFigureOfMerit,
  LIFT_SYSTEMS,
  selectedLift,
} from "../model/liftSystem";
import { resizeToMission } from "../model/resize";
import { startsOf } from "../model/starts";
import { createStudy } from "../model/study";

test("Gundlach problem 4.2 gives a 23 square foot wing with a swept mean chord", () => {
  // Designing Unmanned Aircraft Systems, Fig. 4.6 and Eqs. 4.11–4.13.
  // Both tapers are relative to the root. Work in feet throughout.
  const stations = stationsOf({ x: 0, chord: 2 }, [
    { y: 5, chord: 1, sweepDeg: 30 },
    { y: 10, chord: 0.6, sweepDeg: 30 },
  ]);
  // The panel pairs cover 15 and 8 ft². Integrating the two linear
  // chords squared gives 224/15 ft³ on one side. The first moment
  // of half-area about the root is 275/6 ft³, so y_MAC = 275/69 ft.
  expect(2 * sideArea(stations)).toBeCloseTo(23, 10);
  const mac = meanChord(stations);
  expect(mac.chord).toBeCloseTo(448 / 345, 10);
  expect(mac.x).toBeCloseTo(275 / (69 * Math.sqrt(3)), 10);
});

test("Gundlach Eq. 8.10 relates the MN601-S bench thrust to shaft power", () => {
  const motor = LIFT_SYSTEMS.find(({ id }) => id === "mn601-170-21-12s")!;
  // 6.605 kgf on a 533.4 mm disc in 1.225 kg/m³ air gives 704.55 W
  // ideal power. 47.21 V × 24.7 A at 95% and 98% gives 1085.63 W.
  expect(benchFigureOfMerit(motor)).toBeCloseTo(704.55 / 1085.63, 4);
});

const reference = createStudy("Survey", {
  ...DESIGNS.find(({ id }) => id === "mugin-ev350")!.choices,
  role: "survey",
  profile: "return",
  payloadMass: "1",
  outboundKm: "10",
}).draft;
const mission = resizeToMission(reference, startsOf(reference));

test.each([10, 40])(
  "the %i km survey closes the lift, tail and hover equations",
  (km) => {
    const { preview, loadedKg, missionStatus } = startsOf({
      ...mission,
      choices: {
        ...mission.choices,
        outboundKm: String(km),
        launchElevation: "0",
        launchSpeed: "57.6",
        maxLift: "1.3",
      },
    });
    expect(missionStatus).toBe("ok");
    const geometry = geometryOf(preview);
    // Independently recover area from the station dimensions. At 16 m/s
    // launch speed and a 1.1 launch margin, lift at stall must carry the
    // converged mass plus the app's 1% allowance. Allow for three figures
    // on each dimension and 0.1% mass convergence.
    const [root, tip] = geometry.wing!.stations;
    const area = tip.y * (root.chord + tip.chord);
    const liftN = 0.5 * 1.225 * (16 / 1.1) ** 2 * area * 1.3;
    expect(Math.abs(liftN / (loadedKg! * 9.80665) - 1.01)).toBeLessThan(0.006);
    expect(Math.abs((2 * tip.y) ** 2 / area - 9)).toBeLessThan(0.08);

    // Keane, Sóbester and Scanlan §4.9. Read the completed control
    // analysis back from the rounded geometry, including the actual arms.
    const controls = controlAnalysis(preview);
    if (controls.status !== "ok") throw new Error(controls.message);
    expect(controls.horizontalTailVolume).toBeCloseTo(0.5, 2);
    expect(controls.verticalTailVolume).toBeCloseTo(0.04, 3);

    const lift = selectedLift(preview)!;
    expect(4 * lift.test.thrustKg).toBeGreaterThanOrEqual(2 * loadedKg!);
    expect(Number(preview.choices.hoverFm)).toBe(
      Math.round(100 * benchFigureOfMerit(lift))
    );
  }
);
