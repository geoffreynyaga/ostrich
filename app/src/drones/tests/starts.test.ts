import { evaluate } from "../model/evaluate";
import { openStarts, startsOf } from "../model/starts";
import { createStudy } from "../model/study";

const draftOf = (choices: Record<string, string>) =>
  createStudy("Starts", {
    launch: "catapult",
    landing: "net",
    role: "delivery",
    profile: "return",
    layout: "conventional",
    ...choices,
  }).draft;

test("estimates fill only what is untouched and calculate nothing until confirmed", () => {
  const draft = draftOf({ rootChord: "0.5", tipChord: "" });
  const starts = startsOf(draft);
  expect(Number(starts.preview.choices.span)).toBeGreaterThan(0);
  expect(starts.preview.choices.rootChord).toBe("0.5");
  expect(starts.preview.choices.tipChord).toBe("");
  const offered = openStarts(draft, starts).map(({ field }) => field.id);
  expect(offered).toContain("span");
  expect(offered).not.toContain("rootChord");
  expect(offered).not.toContain("tipChord");
  expect(draft.choices.span).toBeUndefined();
  expect(evaluate(draft).status).toBe("blocked");
});

test("a published reference sets the shape, around the dimensions already entered", () => {
  const { choices } = startsOf(draftOf({ referenceAirframe: "decode1" })).preview;
  const [span, position, tailRoot, wingRoot] = [
    "span",
    "tailplanePosition",
    "tailplaneRoot",
    "rootChord",
  ].map((id) => Number(choices[id]));
  // Keane et al., Decode-1: span, and the distance between the two main spars.
  expect(span).toBe(2.9483);
  expect(position + (tailRoot - wingRoot) / 4).toBeCloseTo(0.995, 7);

  const entered = { span: "3.2", tailplanePosition: "1.25" };
  expect(
    startsOf(draftOf({ referenceAirframe: "decode1", ...entered })).preview
      .choices
  ).toMatchObject(entered);
});
