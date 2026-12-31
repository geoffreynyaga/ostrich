import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { geometryOf } from "../model/designFields";
import {
  balance,
  drawnSize,
  equipment,
  fittedKey,
  overlaps,
  placement,
  setupId,
} from "../model/equipment";
import { evaluate } from "../model/evaluate";
import { writeChoices } from "../model/fields";
import { bodyCutAt } from "../model/geometry";
import { pointMass } from "../model/packaging";
import { startsOf } from "../model/starts";
import { setStudyStore } from "../storage/studyStore";
import { FLYING_WING } from "./fixtures";
import { renderDrones, testStudy } from "./renderDrones";

afterEach(() => setStudyStore(null));

test("confirming the layout settles the balance, and fitting a part reopens it", async () => {
  const user = userEvent.setup();
  const study = testStudy(FLYING_WING);
  const { rows } = renderDrones("/equipment", study);
  const known = () => {
    const { draft } = rows.get(study.id)!;
    const result = evaluate(draft);
    if (result.status !== "ok") throw Error(result.status);
    const parts = equipment(draft, geometryOf(draft), result);
    expect(parts.reduce((sum, { kg }) => sum + kg!, 0)).toBeCloseTo(
      result.takeoffKg,
      7
    );
    return { draft, parts };
  };
  expect(balance(known().parts)).toBeNull();
  await user.click(
    await screen.findByRole("button", { name: /Confirm layout/ })
  );
  await waitFor(() => expect(balance(known().parts)).not.toBeNull());
  const { draft } = known();
  expect(draft.choices.equipmentSetup).toBe(setupId(draft));

  await user.click(screen.getByRole("button", { name: "Electronics" }));
  await user.click(screen.getByLabelText("Companion computer"));
  await waitFor(() =>
    expect(known().parts.map(({ kind }) => kind)).toContain("companion")
  );
  const fitted = known();
  expect(balance(fitted.parts)).toBeNull();
  expect(fitted.draft.choices.equipmentSetup).not.toBe(setupId(fitted.draft));
});

test("no two suggested parts overlap before any hardware is chosen", () => {
  const { draft } = testStudy({
    ...FLYING_WING,
    [fittedKey("companion")]: "yes",
    [fittedKey("powerboard")]: "yes",
  });
  const drawn = equipment(draft, geometryOf(draft), null)
    .filter((part) => !pointMass(part))
    .map((part) => ({ ...part, sizeMm: drawnSize(part) }));
  expect(drawn.map(({ kind }) => kind)).toEqual(
    expect.arrayContaining(["companion", "powerboard", "cargo", "motor"])
  );
  for (const [i, a] of drawn.entries()) {
    expect(a.sizeMm, a.name).not.toBeNull();
    for (const b of drawn.slice(i + 1))
      expect(overlaps(a, b), `${a.name} and ${b.name}`).toBe(false);
  }
});

test("a load goes where it is carried, even after a layout was confirmed", () => {
  const inside = startsOf(
    testStudy({
      ...FLYING_WING,
      layout: "conventional",
      ...placement("payload", [0, 0, 0]),
    }).draft
  ).preview;
  const loads = (mount: string) => {
    const draft = writeChoices(inside, { mount });
    const geometry = geometryOf(draft);
    return {
      geometry,
      parts: equipment(draft, geometry, null).filter(
        ({ group }) => group === "Payload"
      ),
    };
  };
  const [held] = loads("internal").parts;
  expect(held.point.slice(0, 2)).toEqual([0, 0]);
  expect(held.seat).toBe("floor");

  const { geometry, parts } = loads("belly");
  expect(parts).toHaveLength(1);
  const { body } = geometry;
  if (!body) throw Error("no body");
  const top = parts[0].point[2] + parts[0].sizeMm![2] / 2000;
  const { centre, height } = bodyCutAt(body, parts[0].point[0] - body.noseX);
  expect(top).toBeLessThanOrEqual(centre - height / 2 + 1e-9);
  expect(top).toBeGreaterThan(centre - height / 2 - 0.1);

  const pair = loads("wing").parts;
  expect(pair.map(({ point }) => Math.sign(point[1]))).toEqual([-1, 1]);
  for (const { point, sizeMm } of pair) {
    expect(sizeMm).toEqual([300, 100, 150]);
    expect(point[2] + 0.075).toBeLessThan(0);
  }
});
