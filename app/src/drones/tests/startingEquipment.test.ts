import { expect, test } from "vitest";
import { cgRange, cgReading } from "../model/balanceLimits";
import { controlSurfaces, servosOnHinge } from "../model/controlSurfaces";
import { geometryOf } from "../model/designFields";
import {
  balance,
  enteredAxes,
  equipment,
  placement,
  setupId,
} from "../model/equipment";
import { evaluate } from "../model/evaluate";
import { writeChoices } from "../model/fields";
import { LIFT_ID } from "../model/liftSystem";
import { clashes } from "../model/packaging";
import { confirmStarts, openStarts, startsOf } from "../model/starts";
import { testStudy } from "./renderDrones";

const CATAPULT = { launch: "catapult", landing: "net" };
const VTOL = {
  launch: "vtol",
  landing: "vertical",
  lift: "separate",
  [LIFT_ID]: "mn5008-340-18-6s",
};

/** A drone with every entry and position where the app suggests it. */
function started(choices: Record<string, string>) {
  const open = testStudy({
    role: "delivery",
    profile: "return",
    ...choices,
  }).draft;
  const sized = confirmStarts(open, openStarts(open, startsOf(open)));
  const geometry = geometryOf(sized);
  const result = evaluate(sized);
  if (result.status !== "ok") throw new Error(result.status);
  const placed = writeChoices(
    sized,
    Object.assign(
      {},
      ...equipment(sized, geometry, result).map((part) =>
        placement(part.id, part.point, enteredAxes(part))
      )
    )
  );
  const draft = writeChoices(placed, { equipmentSetup: setupId(placed) });
  const [parts, landed] = [false, true].map((landing) =>
    equipment(draft, geometry, result, landing)
  );
  return { draft, geometry, parts, landed };
}

test.each(
  ["conventional", "canard", "tandem", "flying-wing"].flatMap((layout) =>
    [CATAPULT, VTOL].flatMap((launch) =>
      ["2", "5"].map((payloadMass) => ({ layout, payloadMass, ...launch }))
    )
  )
)(
  "$layout with $payloadMass kg on $launch starts with its payload and servos in place",
  (choices) => {
    const { draft, geometry, parts } = started(choices);
    expect(
      clashes(draft, geometry, parts)
        .map(({ message }) => message)
        .filter((message) => /^(Payload|Left servo|Right servo)/.test(message))
    ).toEqual([]);
    expect(
      servosOnHinge(controlSurfaces(draft, geometry, parts), parts)
    ).toEqual([]);
  }
);

test.each<[string, Record<string, string>]>([
  ["on a catapult", { ...CATAPULT, payloadMass: "2" }],
  ["with one motor", { ...CATAPULT, payloadMass: "2", motorCount: "1" }],
  ["with four motors", { ...CATAPULT, payloadMass: "2", motorCount: "4" }],
  ["with a 10 kg payload", { ...CATAPULT, payloadMass: "10" }],
  [
    "thrown by hand",
    { launch: "hand", landing: "belly", payloadMass: "0.45" },
  ],
  ["for inspection", { ...CATAPULT, role: "inspection", payloadMass: "0.5" }],
  ["with the payload below", { ...CATAPULT, payloadMass: "2", mount: "belly" }],
  [
    "with a petrol engine",
    {
      ...CATAPULT,
      payloadMass: "5",
      propulsionType: "reciprocating",
      engineId: "dle20ra",
    },
  ],
  ["with lift rotors", { ...VTOL, payloadMass: "2" }],
])(
  "a conventional drone %s starts balanced at launch and landing",
  (_, choices) => {
    const { draft, geometry, parts, landed } = started({
      layout: "conventional",
      ...choices,
    });
    const places = [parts, landed].map((load) => balance(load)![0] * 1000);
    const range = cgRange(draft, geometry, parts);
    expect(cgReading(range, places).status).toBe("inside");
  }
);
