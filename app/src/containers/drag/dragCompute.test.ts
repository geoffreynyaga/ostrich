import { expectParity } from "../../testing/parity";
import { dragBuildUp, dragWarnings } from "./dragCompute";
import { WORKBOOK_INPUTS } from "./dragFixture";

test("reproduces the workbook drag build-up and flags its cooling term", () => {
  const result = dragBuildUp(WORKBOOK_INPUTS);
  // Each surface's drag depends on its Reynolds number, friction and form factor.
  expectParity(
    Object.fromEntries(result.surfaces.map(({ key, cd0 }) => [key, cd0])),
    {
      fuselage: 0.003601587550700455,
      wing: 0.007202487917250798,
      horizontalTail: 0.002319223326631596,
      verticalTail: 0.0027469963709944823,
    }
  );
  expectParity(result, {
    gearCd0: 0.0017743430499272965,
    cockpitCd0: 0.002729719500964609,
    parasiteCd0: 0.0213930756022927,
    coolingCd0: 0.003423467575196418,
    miscCd0: 0.0004034008333168041,
    totalCd0: 0.02521994401080592,
  });
  expect(dragWarnings(result).map(({ key }) => key)).toContain("cooling-share");
});
