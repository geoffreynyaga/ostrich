import {
  judge,
  score,
  withShapeOf,
} from "../model/objectives";
import { FLYING_WING } from "./fixtures";
import { testStudy } from "./renderDrones";

const draft = (changes: Record<string, string> = {}) =>
  testStudy({ ...FLYING_WING, mount: "belly", ...changes }).draft;
const BASE = [20, 800, 400, 15, 4];

test("the score is the weighted mean of the improvements", () => {
  const better = [10, 800, 400, 30, 4];
  expect(score(draft({ "weight.mass": "50" }), BASE, better)).toBeCloseTo(2, 12);
  expect(
    score(draft({ "weight.mass": "50", "weight.span": "50" }), BASE, better)
  ).toBeCloseTo(Math.SQRT2, 12);
  expect(score(draft({ "weight.glide": "5" }), BASE, better)).toBeCloseTo(2, 12);
});

test("no priority makes up for a failed check or limit", () => {
  const strong = { "weight.power": "100" };
  expect(judge(draft(strong)).refusal).toBeNull();
  expect(judge(draft({ ...strong, spanLimit: "3" })).refusal).toBe(
    "Not met: widest span allowed"
  );
  expect(judge(draft({ ...strong, massLimit: "5" })).refusal).toMatch(
    "heaviest takeoff"
  );
  expect(judge(draft({ ...strong, launchSpeed: "10" })).refusal).toMatch(
    "launch above the stall"
  );
  expect(
    judge(draft({ ...strong, launch: "vtol", lift: "tilt", landing: "vertical" }))
      .refusal
  ).toMatch("Not checked");
  expect(judge(draft({ spanLimit: "" })).refusal).toBe("Entries missing");
});

test("another design lends its shape and nothing else", () => {
  const mixed = withShapeOf(
    draft(),
    draft({ span: "3", cruiseSpeed: "200", payloadMass: "9" })
  );
  expect(mixed.choices.span).toBe("3");
  expect(mixed.choices.cruiseSpeed).toBe("72");
  expect(mixed.choices.payloadMass).toBe("5");
});
