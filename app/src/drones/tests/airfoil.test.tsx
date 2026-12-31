import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { AIRFOIL_KEY } from "../model/airfoil";
import { cadAssembly } from "../model/cad";
import { cadStep } from "../model/cadStep";
import { geometryOf } from "../model/designFields";
import vtolSurvey from "../model/designs/vtol-survey.json";
import { equipment } from "../model/equipment";
import { evaluateFlight } from "../model/evaluate";
import { setStudyStore } from "../storage/studyStore";
import { FLYING_WING } from "./fixtures";
import { renderDrones, testStudy } from "./renderDrones";
import { boundsOf, readStep } from "./stepFile";

afterEach(() => setStudyStore(null));

test("a cambered section reaches the exported wing and leaves the tailplane symmetric", () => {
  const { draft } = testStudy({
    ...vtolSurvey,
    airfoilDesignation: "4412",
    dihedral: "0",
    thickness: "12",
  });
  const geometry = geometryOf(draft);
  const { pointsOf, solids } = readStep(
    cadStep(
      cadAssembly({
        draft,
        geometry,
        parts: equipment(draft, geometry, null),
        issues: [],
      })
    )
  );
  const wing = solids.find((name) => /^Wing/.test(name))!;
  const { min, max } = boundsOf(pointsOf(wing));
  // Abbott and von Doenhoff: the 4412 reaches 9.8% of the chord above its
  // chord line and 2.9% below. The chord is 327.6 mm.
  expect(max[2] / 327.6).toBeCloseTo(0.098, 2);
  expect(-min[2] / 327.6).toBeCloseTo(0.029, 2);

  // Camber would put the highest and the lowest point at different places.
  const tail = pointsOf("Tailplane").sort((a, b) => a[2] - b[2]);
  expect(tail.at(-1)![0]).toBeCloseTo(tail[0][0], 3);
});

test("nothing is worked out from the suggested airfoil until one is chosen", async () => {
  const user = userEvent.setup();
  const study = testStudy({ ...FLYING_WING, [AIRFOIL_KEY]: "" });
  expect(evaluateFlight(study.draft)).toMatchObject({
    status: "blocked",
    missing: [{ id: AIRFOIL_KEY }],
  });
  const { rows } = renderDrones("/airfoil", study);
  await screen.findByRole("heading", { name: "Clark Y (not confirmed)" });
  expect(screen.queryByRole("img", { name: /Moment for/ })).toBeNull();

  await user.click(screen.getAllByRole("button", { name: "23012" })[0]);
  expect(
    await screen.findByRole("img", { name: /Moment for NACA 23012/ })
  ).toBeVisible();
  await vi.waitFor(() =>
    expect(evaluateFlight(rows.get(study.id)!.draft).status).toBe("ok")
  );
});
