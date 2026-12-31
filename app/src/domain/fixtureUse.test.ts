import { imports, sourceFiles } from "../testing/sourceImports";

/**
 * A workbook fixture is the specification a sheet was ported against, not a
 * data source. A page that reads one is showing the workbook's aeroplane
 * rather than the one being designed — the failure that put 520 hp of
 * installed power on the take-off sheet when the engine selected on Sheet 02
 * delivers 163. See the data-flow section of AGENTS.md.
 *
 * Two checks. Fixtures live under a `tests/` directory, so that what may
 * import them is obvious from where they sit rather than from a convention
 * someone has to remember. And no page imports one.
 *
 * These sheets predate the rule. The list may shrink; it must not grow.
 */
const PRE_EXISTING = [
  "containers/drag/DragAnalysis.tsx",
  "containers/vn/VnDiagram.tsx",
  "containers/wingAndAirfoil/WingAndAirfoil.tsx",
  "containers/wingAndAirfoil/WingStructural.tsx",
];

/** The fixtures still sitting beside the code they are the spec for. */
const PRE_EXISTING_FIXTURES = [
  "containers/drag/dragFixture.ts",
  "containers/vn/vnFixture.ts",
  "containers/wingAndAirfoil/aerofoilFixture.ts",
  "containers/wingAndAirfoil/structureFixture.ts",
];

test("production modules cannot read test data", () => {
  const offenders = sourceFiles
    .filter((path) => !/(^|\/)tests?\/|\.test\.[jt]sx?$|^testing\//.test(path))
    .filter((path) => imports(path).some((target) =>
      /(^|\/)tests\/|^testing\/|fixtures?$/i.test(target)
    ));
  expect(offenders.sort()).toEqual(PRE_EXISTING);
});

test("every fixture lives under a tests directory", () => {
  const stray = sourceFiles.filter((path) =>
    /fixtures?\.[jt]sx?$/i.test(path) && !/(^|\/)tests\//.test(path)
  );
  expect(stray.sort()).toEqual(PRE_EXISTING_FIXTURES);
});
