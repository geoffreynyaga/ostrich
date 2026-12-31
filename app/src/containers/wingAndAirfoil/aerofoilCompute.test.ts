import { expectParity } from "../../testing/parity";
import { aerofoil, aerofoilWarnings } from "./aerofoilCompute";
import { WORKBOOK_INPUTS } from "./aerofoilFixture";

it("reproduces the wing and airfoil sheet and names its defects", () => {
  const result = aerofoil(WORKBOOK_INPUTS);
  const { plan, flow, threeD, oswald } = result;

  expectParity(plan, {
    spanM: 13.668181850306434,
    meanChordM: 1.7523310064495428,
    yMgcM: 2.985005231676118,
  });
  // The sheet's root and tip chords enclose about 5% less than the wing area.
  expect(((plan.rootChordM + plan.tipChordM) / 2) * plan.spanM).toBeCloseTo(
    WORKBOOK_INPUTS.wingAreaM2,
    9
  );
  expect(plan.tipChordM / plan.rootChordM).toBeCloseTo(0.45, 12);

  expectParity(flow, {
    reynoldsMeanChordStall: 3766006.099329144,
    reynoldsMeanChordCruise: 9139780.637029612,
    machAtStall: 0.09225273421737126,
    leadingEdgeSuction: 0.37958361500000004,
  });
  expectParity(threeD, {
    liftSlopePolhamusPerRad: 4.732115041231561,
    liftSlopeHelmboldPerRad: 4.876004426805971,
    liftAtZeroIncidence: 0.3303396189341404,
    momentSlope: -0.0716774644857097,
    sectionClmaxAtMgc: 1.6032183908045976,
    wingClmax: 1.4428965517241379,
    cleanStallSpeedKt: 68.13161624036563,
  });
  expectParity(
    Object.fromEntries(oswald.methods.map(({ key, value }) => [key, value])),
    {
      straight: 0.8162149100820796,
      swept: 0.6709219965431283,
      brandt: 0.8596219513089196,
      douglas: 0.7360341998183855,
    }
  );
  // The mean of the last three. The straight-wing method is left out.
  expect(oswald.average).toBeCloseTo(0.7555260492234778, 9);

  expect(aerofoilWarnings(WORKBOOK_INPUTS, result).map(({ key }) => key)).toEqual(
    expect.arrayContaining([
      "clmax-sweep-blank",
      "oswald-average-excludes-straight",
    ])
  );
});
