import { expectParity } from "../../testing/parity";
import {
  structureWarnings,
  wingBoxBuckling,
  wingStructure,
} from "./structureCompute";
import { WORKBOOK_INPUTS } from "./structureFixture";

it("reproduces the wing structure sheet and names its blank taper term", () => {
  const result = wingStructure(WORKBOOK_INPUTS, "workbook");

  expectParity(result, {
    maxBendingMomentLbf: 163279.11956697705,
    sparCapAreaIn2: 2.963719742813918,
    secondMomentFt4: 0.006586615180700213,
    torsionLbf: -8871.217990477171,
    requiredSkinThicknessIn: 0.0028328370745226705,
    shearForceLbf: 16672.499999999996,
    requiredWebThicknessIn: 0.06041407271764846,
    requiredCapAreaIn2: 2.7664146848989297,
    skinWeightLbf: 53.319663435392215,
    webWeightLbf: 8.81641896747662,
    capWeightLbf: 78.13442540982084,
    ribCount: 8,
    ribWeightLbf: 8.316781635540094,
    wingWeightLbf: 297.17457889645954,
  });

  const warnings = structureWarnings(WORKBOOK_INPUTS, result);
  expect(warnings).toContainEqual(
    expect.objectContaining({ key: "b562", severity: "defect" })
  );
  // The sheet's own stock thicknesses carry the load.
  const keys = warnings.map(({ key }) => key);
  expect(keys).not.toContain("skin-thin");
  expect(keys).not.toContain("web-thin");
});

it("flags a web too thin for the shear and for buckling", () => {
  const thin = { ...WORKBOOK_INPUTS, webThicknessIn: 0.025 };
  const result = wingStructure(thin);

  expect(
    structureWarnings(thin, result, wingBoxBuckling(thin, result)).map(
      ({ key }) => key
    )
  ).toEqual(expect.arrayContaining(["web-thin", "web-buckling"]));
});
