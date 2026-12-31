import { KNOT_TO_FPS } from "../../domain/constants";
import {
  deriveMission,
  missionCurves,
  missionVerdict,
  MissionInputs,
} from "./missionCompute";

const inputs: MissionInputs = {
  mtowLb: 5850,
  cd0: 0.02521994401080592,
  aspectRatio: 7.8,
  rollingFriction: 0.04,
  liftoffSpeedKnots: 67.11577841941003,
  cdTakeoff: 0.1496232646675819,
  clTakeoff: 1.4869053204776603,
  groundRunFt: 900,
  altitudeFt: 10000,
  turnLoadFactor: 1.4,
  // The sheet's turn is level, Gudmundsson eq. (3-1): eq. (3-2) at P_S = 0.
  specificEnergyFps: 0,
  rateOfClimbFpm: 1500,
  climbSpeedKnots: 75.22503345993844,
  cruiseSpeedKnots: 140,
  serviceCeilingFt: 25000,
  desiredWingLoading: 22.691275793164802,
  propEfficiencyAltitude: 0.75,
  stallSpeedKcas: 61,
};

/** Rows 44 and 53 of "PERFORMANCE SIZING " in `1. initial sizing.xlsx`. */
const SHEET_ROWS = {
  6: {
    twTurn: 0.218102808,
    twRateOfClimb: 0.293110478,
    twGroundRun: 0.376266564,
    twCruise: 0.212230575,
    twServiceCeiling: 0.099424244,
    bhpTurnSeaLevel: 1038.377140269,
    bhpRateOfClimbSeaLevel: 527.8348831962398,
    bhpGroundRunSeaLevel: 604.53940539,
    bhpCruiseSeaLevel: 1010.419718515,
    bhpServiceCeilingSeaLevel: 477.13351175,
    clStallBase: 0.475953847,
  },
  24: {
    twTurn: 0.099484983,
    twRateOfClimb: 0.279610133,
    twGroundRun: 0.290284563,
    twCruise: 0.075996053,
    twServiceCeiling: 0.090712586,
    bhpTurnSeaLevel: 473.643295372,
    bhpRateOfClimbSeaLevel: 503.5233914804096,
    bhpGroundRunSeaLevel: 466.3939714504225,
    bhpCruiseSeaLevel: 361.813608356,
    bhpServiceCeilingSeaLevel: 435.326567047,
    clStallBase: 1.9038153867493408,
  },
};

const curvesFor = (mission: MissionInputs) =>
  missionCurves(mission, deriveMission(mission));

it("reproduces the constraint sheet and its narrow climb margin", () => {
  const curves = curvesFor(inputs);
  for (const [wingLoading, expected] of Object.entries(SHEET_ROWS)) {
    const row = curves.find(
      (point) => point.wingLoading === Number(wingLoading)
    )!;
    for (const [key, value] of Object.entries(expected))
      expect(
        row[key as keyof typeof row] / value,
        `${key} at ${wingLoading}`
      ).toBeCloseTo(1, 7);
  }

  const verdict = missionVerdict(
    curves,
    inputs.desiredWingLoading,
    508.69565217391306
  );
  expect(verdict.bindingLabel).toBe("Rate of climb");
  expect(verdict.bhpRequired).toBeCloseTo(499.536, 2);
  expect(verdict.consistentWithSref).toBe(true);
  expect(
    missionVerdict(curves, inputs.desiredWingLoading, 400).consistentWithSref
  ).toBe(false);
});

it("adds specific excess power to the turn alone, Gudmundsson eq. (3-2)", () => {
  const level = curvesFor(inputs);
  const energetic = curvesFor({ ...inputs, specificEnergyFps: 20 });

  energetic.forEach((point, index) => {
    expect(point.twTurn - level[index].twTurn).toBeCloseTo(
      20 / (140 * KNOT_TO_FPS),
      12
    );
    expect(point.twCruise).toBe(level[index].twCruise);
    expect(point.twRateOfClimb).toBe(level[index].twRateOfClimb);
  });
});
