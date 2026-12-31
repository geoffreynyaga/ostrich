import { expectParity } from "../../../testing/parity";
import { weightsBreakdown, weightsWarnings } from "../weightsCompute";
import { WORKBOOK_INPUTS } from "./weightsFixture";

test("reproduces the workbook component weights and balance and reports its wing defect", () => {
  const result = weightsBreakdown(WORKBOOK_INPUTS, "workbook");
  // Each average covers every published method for its component.
  expectParity(
    Object.fromEntries(result.rows.map((row) => [row.key, row.averageLb])),
    {
      wing: 649.9377800282598,
      mainGear: 216.59860676500156,
      noseGear: 64.39172706483694,
      horizontalTail: 91.29834407398171,
      verticalTail: 60.23010323180991,
      fuselage: 369.27423803031,
      installedEngine: 1334.5237713252188,
      fuelSystem: 95.23792286629609,
      flightControl: 87.09031861233433,
      hydraulicSystem: 5.8500000000000005,
      avionicSystem: 147.51178171543185,
      electricalSystem: 187.31803201032287,
      furnishings: 238.4571015398091,
    }
  );
  expectParity(result, {
    emptyWeightLb: 3547.719727263613,
    emptyMomentLbM: 10973.751278013837,
    emptyWeightError: -0.03798335671720237,
    grossWeightLb: 5709.925184377817,
    mtowErrorLb: -140.07481562218345,
  });
  expectParity(
    Object.fromEntries(result.cases.map((c) => [c.key, c.cgFractionMac])),
    {
      crewFuel: 0.30398345209718897,
      empty: 0.28144476556847514,
      noPayload: 0.3859660018331704,
      mtow: 0.4306083561250074,
    }
  );
  expect(weightsWarnings(result)).toContainEqual(
    expect.objectContaining({ key: "raymer-wing-lambda", severity: "defect" })
  );
});
