import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { CLARK_Y } from "../../domain/airfoil";
import {
  AIRFOIL_KEY,
  selectedAirfoil,
  UAV_AIRFOIL_PRESETS,
} from "../model/airfoil";
import { cadAssembly } from "../model/cad";
import { cadStep } from "../model/cadStep";
import { geometryOf } from "../model/designFields";
import vtolSurvey from "../model/designs/vtol-survey.json";
import { equipment } from "../model/equipment";
import { checkAssembly, evaluateFlight } from "../model/evaluate";
import { partFaces, seatOf } from "../model/mesh";
import {
  camberAt,
  sectionHeights,
  sectionLoop,
  SMOOTH_SECTION,
} from "../model/section";
import { openStarts, startsOf } from "../model/starts";
import { studyFile } from "../model/studyFile";
import { setStudyStore } from "../storage/studyStore";
import { FLYING_WING } from "./fixtures";
import { renderDrones, testStudy } from "./renderDrones";

afterEach(() => setStudyStore(null));

test("new drone defaults to unconfirmed Clark Y with 4412 second in options", () => {
  expect(UAV_AIRFOIL_PRESETS[0].designation).toBe(CLARK_Y);
  expect(UAV_AIRFOIL_PRESETS[1].designation).toBe("4412");

  const { draft } = testStudy({ layout: "conventional" });
  const chosen = selectedAirfoil(draft);
  expect(chosen.designation).toBe("clark-y");
  expect(chosen.isDefault).toBe(true);
  expect(chosen.isConfirmed).toBe(false);

  const starts = startsOf(draft);
  const open = openStarts(draft, starts).find(
    ({ field }) => field.id === AIRFOIL_KEY
  );
  expect(open?.value).toBe("clark-y");
});

test("scaling thickness to 15% keeps the Clark Y camber line unchanged", () => {
  const heightsOwn = sectionHeights("clark-y", 0.1170712);
  const heights15 = sectionHeights("clark-y", 0.15);

  for (const frac of [0.25, 0.42, 0.6, 0.8]) {
    const [bOwn, tOwn] = heightsOwn(frac);
    const [b15, t15] = heights15(frac);
    expect((b15 + t15) / 2).toBeCloseTo((bOwn + tOwn) / 2, 5);
    expect((b15 + t15) / 2).toBeCloseTo(camberAt("clark-y", frac), 5);
    expect(t15 - b15).toBeGreaterThan(tOwn - bOwn);
  }
  const loop15 = sectionLoop("clark-y", 0.15, SMOOTH_SECTION);
  const maxDepth = Math.max(
    ...loop15
      .filter(([x]) => x > 0.15 && x < 0.45)
      .map(([x]) => {
        const [b, t] = heights15(x);
        return t - b;
      })
  );
  expect(maxDepth).toBeCloseTo(0.15, 2);
});

test("chosen NACA 4412 produces a cambered wing in 3D mesh and STEP while keeping tail symmetric", () => {
  const { draft } = testStudy({
    ...(vtolSurvey as Record<string, string>),
    airfoilDesignation: "4412",
    dihedral: "0",
    thickness: "12",
  });
  const geometry = geometryOf(draft);
  const parts = partFaces(geometry, geometry.thickness!);
  const wingPart = parts.find(({ id }) => id === "wing")!;
  const tailPart = parts.find(({ id }) => id === "tailplane")!;

  const zBounds = (faces: typeof wingPart.faces) => {
    const zs = faces.flat().map(([, , z]) => z);
    return { min: Math.min(...zs), max: Math.max(...zs) };
  };
  const wingZ = zBounds(wingPart.faces);
  const tailZ = zBounds(tailPart.faces);

  // NACA 4412 has 4% positive camber, so the upper surface rises much further above z=0 than the lower surface drops.
  expect(wingZ.max).toBeGreaterThan(Math.abs(wingZ.min) * 2);
  expect(wingZ.max + wingZ.min).toBeGreaterThan(0.01);
  // Tailplane stays symmetric around its mounting seat on the tail boom.
  const tailSeat = seatOf(
    geometry.surfaces.find(({ id }) => id === "tailplane")!,
    geometry.body
  ).centre;
  expect((tailZ.max + tailZ.min) / 2).toBeCloseTo(tailSeat, 6);

  // Verify STEP export carries the same upward camber on the wing B-spline surfaces.
  const assembly = cadAssembly({
    draft,
    geometry,
    parts: equipment(draft, geometry, null),
    issues: [],
  });
  const wingBodies = assembly.bodies.filter(
    ({ name, skin }) =>
      Boolean(skin) && /wing/i.test(name) && !/rib|spar|joint|tube/i.test(name)
  );
  expect(wingBodies.length).toBeGreaterThan(0);
  const tailBody = assembly.bodies.find(({ name }) => name === "Tailplane")!;
  const skinZBounds = (skins: NonNullable<(typeof tailBody)["skin"]>) => {
    const zs = skins.flatMap(({ points }) => points.flat().map(([, , z]) => z));
    return { min: Math.min(...zs), max: Math.max(...zs) };
  };
  const stepWingZ = skinZBounds(wingBodies.flatMap(({ skin }) => skin!));
  const stepTailZ = skinZBounds(tailBody.skin!);
  expect(stepWingZ.max).toBeGreaterThan(Math.abs(stepWingZ.min) * 2);
  expect((stepTailZ.max + stepTailZ.min) / 2).toBeCloseTo(tailSeat * 1000, 4);

  const step = cadStep(assembly);
  expect(step).toContain("B_SPLINE_SURFACE");
  // Parse the first Wing skin solid's CARTESIAN_POINTs directly from the STEP text and confirm upward camber.
  const firstWingName = wingBodies[0].name;
  const wingEnd = step.indexOf(`MANIFOLD_SOLID_BREP('${firstWingName}'`);
  const wingStart = step.lastIndexOf("MANIFOLD_SOLID_BREP('", wingEnd - 1);
  const wingBlock = step.slice(wingStart, wingEnd);
  const stepZs = [
    ...wingBlock.matchAll(/CARTESIAN_POINT\('',\([^,]+,[^,]+,([^)]+)\)\)/g),
  ].map(([, z]) => Number(z));
  expect(stepZs.length).toBeGreaterThan(100);
  expect(Math.max(...stepZs)).toBeGreaterThan(30);
  expect(Math.max(...stepZs)).toBeGreaterThan(
    Math.abs(Math.min(...stepZs)) * 2
  );
});

test("study file exports wing, tailplane, and fin airfoils with source, status, and coordinates", () => {
  const defaultStudy = testStudy({ layout: "conventional", span: "2" });
  const defaultFile = studyFile(
    defaultStudy,
    startsOf(defaultStudy.draft),
    null
  );
  const wingDefault = defaultFile.derived!.airfoils!.wing;
  expect(wingDefault).toMatchObject({
    name: "Clark Y",
    designation: "clark-y",
    chosen: false,
    default: true,
  });
  expect(wingDefault.source).toContain("UIUC Airfoil Coordinates Database");
  expect(wingDefault.coordinates.length).toBeGreaterThan(20);

  const tailDefault = defaultFile.derived!.airfoils!.tailplane;
  const finDefault = defaultFile.derived!.airfoils!.fin;
  expect(tailDefault).toMatchObject({
    name: "NACA 0012",
    designation: "0012",
    thickness: 0.12,
    ownThickness: 0.12,
    chosen: false,
    default: true,
  });
  expect(finDefault).toMatchObject({
    name: "NACA 0012",
    designation: "0012",
    thickness: 0.12,
    ownThickness: 0.12,
    chosen: false,
    default: true,
  });
  expect(tailDefault.source).toContain("NACA Report 460");

  const chosenStudy = testStudy({
    ...(vtolSurvey as Record<string, string>),
    airfoilDesignation: "4412",
  });
  const result = checkAssembly(
    chosenStudy.draft,
    evaluateFlight(chosenStudy.draft)
  );
  const chosenFile = studyFile(
    chosenStudy,
    startsOf(chosenStudy.draft),
    result.status === "ok" ? result : null
  );
  expect(chosenFile.derived!.airfoils!.wing).toMatchObject({
    name: "NACA 4412",
    designation: "4412",
    thickness: 0.15,
    ownThickness: 0.12,
    chosen: true,
    default: false,
  });
  expect(chosenFile.derived!.airfoils!.tailplane).toMatchObject({
    name: "NACA 0012",
    designation: "0012",
    thickness: 0.12,
    ownThickness: 0.12,
    chosen: false,
    default: true,
  });
  expect(chosenFile.derived!.airfoils!.fin).toMatchObject({
    name: "NACA 0012",
    designation: "0012",
    thickness: 0.12,
    ownThickness: 0.12,
    chosen: false,
    default: true,
  });
});

test("Airfoil menu step shows the profile and all three coefficient curves", async () => {
  const user = userEvent.setup();
  const study = testStudy(vtolSurvey as Record<string, string>);
  renderDrones("/airfoil", study);

  // Menu has a dedicated Airfoil entry under Airframe.
  expect(await screen.findByRole("link", { name: "Airfoil" })).toHaveAttribute(
    "aria-current",
    "page"
  );

  // Clark Y is tabulated and has no designation to decode.
  expect(
    screen.getByRole("img", { name: /Clark Y airfoil cross-section/ })
  ).toBeVisible();
  expect(screen.queryByText("Reading Clark Y")).not.toBeInTheDocument();
  expect(
    screen.queryByText(/Wing cross-section, designation meaning/)
  ).not.toBeInTheDocument();

  // All three coefficient curves render together.
  expect(
    await screen.findByRole("img", { name: /Lift for Clark Y/ })
  ).toBeVisible();
  expect(screen.getByRole("img", { name: /Drag for Clark Y/ })).toBeVisible();
  expect(screen.getByRole("img", { name: /Moment for Clark Y/ })).toBeVisible();

  // Switching to NACA 23012 updates the profile and coefficient curves.
  await user.click(screen.getAllByRole("button", { name: "23012" })[0]);
  expect(
    screen.getByRole("img", { name: /NACA 23012 airfoil cross-section/ })
  ).toBeVisible();
  expect(screen.queryByText("Reading NACA 23012")).not.toBeInTheDocument();
  expect(
    await screen.findByRole("img", { name: /Moment for NACA 23012/ })
  ).toBeVisible();
});

test("Airfoil step holds back the three polar graphs until the default airfoil is confirmed", async () => {
  const study = testStudy({ ...FLYING_WING, [AIRFOIL_KEY]: "" });
  renderDrones("/airfoil", study);

  expect(
    await screen.findByRole("heading", {
      level: 1,
      name: "Clark Y (not confirmed)",
    })
  ).toBeVisible();
  expect(
    screen.getByText(/Confirm the airfoil in the panel on the right/)
  ).toBeVisible();
  expect(screen.queryByRole("img", { name: /Moment for Clark Y/ })).toBeNull();
  expect(evaluateFlight(study.draft)).toMatchObject({
    status: "blocked",
    missing: [{ id: AIRFOIL_KEY }],
  });
});

test("the three section curves use labelled reference flow without cruise inputs", async () => {
  renderDrones("/airfoil", testStudy({ [AIRFOIL_KEY]: "4412" }));

  expect(
    await screen.findByRole("img", { name: /Lift for NACA 4412/ })
  ).toBeVisible();
  expect(screen.getByRole("img", { name: /Drag for NACA 4412/ })).toBeVisible();
  expect(
    screen.getByRole("img", { name: /Moment for NACA 4412/ })
  ).toBeVisible();
  expect(screen.getByText(/Reference flow.*Re 500k/)).toBeVisible();
});
