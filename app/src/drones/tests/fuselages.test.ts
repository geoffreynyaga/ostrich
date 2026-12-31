import { BODY_SECTIONS } from "../model/bodySections";
import { BODY, geometryOf } from "../model/designFields";
import { DESIGNS } from "../model/designs";
import { equipment } from "../model/equipment";
import { evaluate } from "../model/evaluate";
import { fuselageOf } from "../model/fuselages";
import { bodyCutAt } from "../model/geometry";
import { clashes } from "../model/packaging";
import { startsOf } from "../model/starts";
import { createStudy } from "../model/study";

test("a study from a real aircraft starts with its body as an estimate", () => {
  const { choices } = DESIGNS.find(({ id }) => id === "mfe-believer")!;
  const starts = startsOf(createStudy("Test", choices).draft);
  expect(starts.byId.get(BODY_SECTIONS.id)).toMatchObject({
    value: fuselageOf("mfe-believer")!.sections,
    basis: expect.stringContaining("The height is published."),
  });
  expect(starts.byId.get(BODY.height.id)).toMatchObject({
    value: "0.185",
    basis: "Published for the MakeFlyEasy Believer",
  });
  expect(starts.byId.get(BODY.width.id)?.basis).toBe(
    "Read from pictures of the MakeFlyEasy Believer"
  );
  const body = geometryOf(starts.preview)!.body!;
  // Widest near the front, and a slim tail.
  expect(bodyCutAt(body, 0.2 * body.length).width).toBeCloseTo(0.19, 3);
  expect(bodyCutAt(body, 0.78 * body.length).width).toBeCloseTo(0.0855, 3);
});

test("everything in the complete designs fits inside them", () => {
  for (const { id, choices } of DESIGNS.filter(({ choices }) => choices.span)) {
    const { draft } = createStudy("Test", choices);
    const geometry = geometryOf(draft);
    const result = evaluate(draft);
    if (result.status !== "ok") throw new Error(id);
    const parts = equipment(draft, geometry, result, false);
    expect([id, clashes(draft, geometry, parts)]).toEqual([id, []]);
  }
});
