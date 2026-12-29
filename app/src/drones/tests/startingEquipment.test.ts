import { expect, test } from "vitest";
import { controlSurfaces, servosOnHinge } from "../model/controlSurfaces";
import { geometryOf } from "../model/designFields";
import {
  enteredAxes,
  equipment,
  placement,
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

test.each(
  ["conventional", "canard", "tandem", "flying-wing"].flatMap((layout) =>
    [CATAPULT, VTOL].flatMap((launch) =>
      ["2", "5"].map((payloadMass) => ({ layout, payloadMass, ...launch }))
    )
  )
)(
  "$layout with $payloadMass kg on $launch starts with its payload and servos in place",
  (choices) => {
    const open = testStudy({
      role: "delivery",
      profile: "return",
      ...choices,
    }).draft;
    const sized = confirmStarts(open, openStarts(open, startsOf(open)));
    const geometry = geometryOf(sized);
    const result = evaluate(sized);
    if (result.status !== "ok") throw new Error(result.status);
    const draft = writeChoices(
      sized,
      Object.assign(
        {},
        ...equipment(sized, geometry, result).map((part) =>
          placement(part.id, part.point, enteredAxes(part))
        )
      )
    );
    const parts = equipment(draft, geometry, result);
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
