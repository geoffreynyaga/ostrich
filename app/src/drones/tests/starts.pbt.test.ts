import * as fc from "fast-check";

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
import { bodyWidthAt } from "../model/geometry";
import { LIFT_ID } from "../model/liftSystem";
import { clashes } from "../model/packaging";
import { fieldsOf, problemWith } from "../model/requirements";
import { confirmStarts, openStarts, startsOf } from "../model/starts";
import { createStudy } from "../model/study";
import { solveLattice } from "../model/vortexLattice";

const options = {
  numRuns: 30,
  ...(process.env.FC_SEED ? { seed: Number(process.env.FC_SEED) } : {}),
  ...(process.env.FC_PATH ? { path: process.env.FC_PATH } : {}),
};

const CATAPULT = { launch: "catapult", landing: "net" };
const VTOL = {
  launch: "vtol",
  landing: "vertical",
  lift: "separate",
  [LIFT_ID]: "mn5008-340-18-6s",
};
const payload = fc.integer({ min: 20, max: 50 }).map((n) => String(n / 10));

/** A drone with every entry and position where the app suggests it. */
function started(choices: Record<string, string>) {
  const { draft: open } = createStudy("Started", {
    role: "delivery",
    ...choices,
  });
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
  return { draft, geometry, result, parts, landed };
}

test("catapult missions start with complete entries and a solvable design", () => {
  fc.assert(
    fc.property(
      fc.record({
        layout: fc.constantFrom(
          "flying-wing",
          "canard",
          "tandem",
          "bwb",
          "conventional"
        ),
        profile: fc.constantFrom(
          "return",
          "station-return",
          "one-way",
          "overhead"
        ),
        payloadMass: payload,
      }),
      (choices) => {
        const { draft, result } = started({ ...CATAPULT, ...choices });
        expect(
          fieldsOf(draft).filter((field) => problemWith(draft, field))
        ).toEqual([]);
        expect(
          result.evidence.filter(({ finding }) => finding === "not-met")
        ).toEqual([]);
      }
    ),
    options
  );
}, 60_000);

test("suggested equipment clears the wing and balances before and after delivery", () => {
  fc.assert(
    fc.property(
      fc.record({
        layout: fc.constantFrom("conventional", "tandem", "canard", "flying-wing"),
        payloadMass: fc.integer({ min: 5, max: 80 }).map((n) => String(n / 10)),
      }),
      fc.constantFrom(CATAPULT, VTOL),
      (choices, launch) => {
        const { draft, geometry, parts, landed } = started({
          profile: "return",
          ...choices,
          ...launch,
        });
        expect(clashes(draft, geometry, parts)).toEqual([]);
        expect(
          servosOnHinge(controlSurfaces(draft, geometry, parts), parts)
        ).toEqual([]);
        const places = [parts, landed].map((load) => balance(load)![0] * 1000);
        expect(cgReading(cgRange(draft, geometry, parts), places).status).toBe(
          "inside"
        );
      }
    ),
    {
      ...options,
      examples: [
        [{ layout: "canard", payloadMass: "1.5" }, VTOL],
        [{ layout: "flying-wing", payloadMass: "2" }, CATAPULT],
        [{ layout: "conventional", payloadMass: "2" }, VTOL],
        [{ layout: "conventional", payloadMass: "6.1" }, VTOL],
      ],
    }
  );
}, 60_000);

test("a canard of any payload is proportioned to stall its foreplane first", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 20, max: 100 }).map((n) => String(n / 10)),
      (payloadMass) => {
        const { draft: open } = createStudy("Canard", {
          ...CATAPULT,
          role: "delivery",
          profile: "return",
          layout: "canard",
          payloadMass,
        });
        const { preview } = startsOf(open);
        const geometry = geometryOf(preview);
        const { body, mac, areaM2, liftingM2, spanM } = geometry;
        const [foreplane, fin] = geometry.surfaces;
        const [root, tip] = foreplane.stations;
        const quarterX = mac!.x + mac!.chord / 4;

        expect(1 - areaM2! / liftingM2!, "area split").toBeCloseTo(0.25, 2);
        expect(2 * tip.y, "foreplane span").toBeGreaterThan(
          3 * bodyWidthAt(body!, root.x + root.chord / 2)
        );
        const [base, top] = fin.stations;
        const arm = base.x + base.chord / 4 - quarterX;
        expect(
          (base.chord * top.y * arm) / (spanM! * areaM2!),
          "fin volume"
        ).toBeCloseTo(0.04, 3);

        // Lift coefficients that trim at the stall, balanced 10% ahead.
        const cgX = solveLattice(geometry)!.neutralX - 0.1 * mac!.chord;
        const share =
          (quarterX - cgX) / (quarterX - root.x - root.chord / 4);
        const total = Number(preview.choices.maxLift) * liftingM2!;
        const onForeplane = (share * total) / (liftingM2! - areaM2!);
        expect(onForeplane).toBeGreaterThan(((1 - share) * total) / areaM2!);
        expect(onForeplane).toBeLessThan(1.35);
      }
    ),
    options
  );
}, 60_000);
