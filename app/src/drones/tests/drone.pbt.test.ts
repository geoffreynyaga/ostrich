import * as fc from "fast-check";

import { boomPairs } from "../model/boom";
import { controlSurfaces } from "../model/controlSurfaces";
import { geometryOf } from "../model/designFields";
import { DESIGNS } from "../model/designs";
import survey from "../model/designs/vtol-survey.json";
import { equipment } from "../model/equipment";
import { evaluate } from "../model/evaluate";
import { writeChoices } from "../model/fields";
import { hoverRotors } from "../model/hover";
import { score } from "../model/objectives";
import { drawnDiscClashes } from "../model/packaging";
import { payloadPlan } from "../model/payloadFields";
import { airframeHits } from "../model/propellerClearance";
import { resizeToMission } from "../model/resize";
import { roughMasses, startsOf } from "../model/starts";
import { createStudy } from "../model/study";
import { FLYING_WING } from "./fixtures";
import { rotor } from "./hoverRotors";

const options = (numRuns: number) => ({
  numRuns,
  ...(process.env.FC_SEED ? { seed: Number(process.env.FC_SEED) } : {}),
  ...(process.env.FC_PATH ? { path: process.env.FC_PATH } : {}),
});
/** Allowed for the properties that solve whole aircraft, on a busy machine. */
const SLOW_MS = 30_000;
const draftOf = (choices: Record<string, string>) =>
  createStudy("Property", choices).draft;
const tenths = (min: number, max: number) =>
  fc.integer({ min: min * 10, max: max * 10 }).map((n) => n / 10);

/** What is dropped at the site never exceeds what was loaded. */
const loads = fc
  .record({
    loaded: tenths(1, 6),
    share: fc.integer({ min: 0, max: 100 }),
    collected: tenths(0.1, 6),
  })
  .map(({ loaded, share, collected }) => ({
    loaded,
    delivered: Math.max(0.1, (loaded * share) / 100),
    collected,
  }));
const exchange = ({ loaded, delivered, collected }: Record<string, number>) => ({
  payloadMass: String(loaded),
  payloadEvent: "exchange",
  deliveredMass: String(delivered),
  collectedMass: String(collected),
});

test("payload mass is conserved through an exchange, or left unknown", () => {
  fc.assert(
    fc.property(loads, tenths(0.1, 5), (load, excess) => {
      const plan = (changes: Record<string, number>) =>
        payloadPlan(
          draftOf({
            ...exchange({ ...load, ...changes }),
            profile: "station-return",
          })
        );
      const after = load.loaded - load.delivered + load.collected;
      const { phases, landingKg, heaviestKg } = plan({});
      expect(phases[0].massKg).toBeCloseTo(load.loaded, 9);
      for (const { massKg } of phases.slice(1))
        expect(massKg).toBeCloseTo(after, 9);
      expect(landingKg).toBeCloseTo(after, 9);
      expect(heaviestKg).toBeCloseTo(Math.max(load.loaded, after), 9);
      expect(plan({ delivered: load.loaded + excess }).landingKg).toBeNull();
    }),
    options(100)
  );
});

test("the solved aircraft carries its parts, payload, energy and reserve", () => {
  fc.assert(
    fc.property(
      loads,
      fc.integer({ min: 2, max: 60 }),
      fc.integer({ min: 100, max: 800 }),
      fc.integer({ min: 0, max: 30 }),
      (load, km, packPower, reserve) => {
        const result = evaluate(
          draftOf({
            ...FLYING_WING,
            ...exchange(load),
            mount: "belly",
            outboundKm: String(km),
            returnKm: String(km),
            packPower: String(packPower),
            reserveShare: String(reserve),
          })
        );
        if (result.status !== "ok") throw new Error(JSON.stringify(result));
        const { loadedKg, takeoffKg, batteryKg, items, energy } = result;
        expect(items.reduce((sum, { kg }) => sum + kg, 0)).toBeCloseTo(
          loadedKg,
          6
        );
        const after = load.loaded - load.delivered + load.collected;
        expect(loadedKg - takeoffKg).toBeCloseTo(
          Math.max(0, after - load.loaded),
          9
        );
        const drawnWh = Math.max(...energy.packs.map((pack) => pack.drawnWh));
        const peakW = Math.max(
          ...energy.packs.flatMap(({ phases }) => phases.map((p) => p.peakW))
        );
        // 200 Wh/kg, of which 80% may be used.
        const forEnergy = drawnWh / (200 * 0.8 * (1 - reserve / 100));
        expect(batteryKg).toBeCloseTo(
          Math.max(forEnergy, peakW / packPower),
          6
        );
      }
    ),
    options(100)
  );
});

test("hovering rotors hold the weight without tipping", () => {
  const shift = tenths(-0.2, 0.2);
  const weight = fc.integer({ min: 1, max: 10 });
  fc.assert(
    fc.property(
      fc.array(fc.tuple(shift, shift, weight), { minLength: 4, maxLength: 4 }),
      fc.integer({ min: 1, max: 40 }),
      (corners, kg) => {
        const parts = corners.map(([dx, dy], i) =>
          rotor(String(i), (i % 2 ? 1 : -1) + dx, (i < 2 ? -1 : 1) + dy)
        );
        // A weighted mean of the rotor positions is always between them.
        const total = corners.reduce((sum, [, , w]) => sum + w, 0);
        const cg = [0, 1].map(
          (axis) =>
            corners.reduce((sum, [, , w], i) => sum + w * parts[i].point[axis], 0) /
            total
        );
        const rotors = hoverRotors(parts, [cg[0], cg[1], 0], kg, 1.225)!;
        const moment = (arm: (i: number) => number) =>
          rotors.reduce((sum, { thrustKg }, i) => sum + thrustKg * arm(i), 0);
        expect(moment(() => 1)).toBeCloseTo(kg, 6);
        for (const axis of [0, 1])
          expect(moment((i) => parts[i].point[axis] - cg[axis])).toBeCloseTo(0, 6);
        for (const { thrustKg } of rotors)
          expect(thrustKg).toBeGreaterThanOrEqual(-1e-9);
      }
    ),
    options(200)
  );
});

const VTOL = {
  ...FLYING_WING,
  launch: "vtol",
  landing: "vertical",
  hardwareId: "at5220-6s-380-18-16000",
  liftSystemId: "mn5008-340-18-6s",
};

test("suggested lift motors pair up on booms and clear every propeller", () => {
  fc.assert(
    fc.property(
      fc.record({
        layout: fc.constantFrom("flying-wing", "conventional"),
        lift: fc.constantFrom("separate", "tilt"),
        liftLayout: fc.constantFrom("h", "x"),
        motorCount: fc.constantFrom("1", "2", "3"),
        span: tenths(2, 4).map(String),
      }),
      (choices) => {
        const draft = draftOf({ ...VTOL, ...choices });
        const parts = equipment(draft, geometryOf(draft), null);
        const [left, right] = boomPairs(parts).map((pair) =>
          pair.map(({ point }) => point)
        );
        const [front, rear] = left;
        const out = -front[1];
        expect(rear[1]).toBeCloseTo(-out, 9);
        for (const [, y] of right) expect(y).toBeCloseTo(out, 9);
        const length = rear[0] - front[0];
        if (choices.liftLayout === "x") expect(length).toBeCloseTo(2 * out, 8);
        else expect(length).toBeGreaterThan(2 * out);
        expect(drawnDiscClashes(parts)).toEqual([]);
      }
    ),
    options(100)
  );
});

test("suggested lift booms stay centred on the balance point", () => {
  const base = Object.fromEntries(
    Object.entries(survey).filter(([key]) => !key.startsWith("equipment.lift"))
  );
  fc.assert(
    fc.property(fc.integer({ min: -150, max: 50 }), (moveMm) => {
      const at = (mm: number) => {
        const draft = writeChoices(draftOf(base), {
          "equipment.battery.x": String(mm),
        });
        const result = evaluate(draft);
        if (result.status !== "ok") throw new Error(JSON.stringify(result));
        return equipment(draft, geometryOf(draft), result);
      };
      const parts = at(Number(survey["equipment.battery.x"]) + moveMm);
      const rest = parts.filter(({ kind }) => kind !== "lift");
      const kg = rest.reduce((sum, part) => sum + part.kg!, 0);
      const cgX =
        rest.reduce((sum, part) => sum + part.point[0] * part.kg!, 0) / kg;
      const [front, rear] = boomPairs(parts)[0];
      expect((front.point[0] + rear.point[0]) / 2).toBeCloseTo(cgX, 5);
    }),
    options(10)
  );
}, SLOW_MS);

test("a propeller hits the airframe exactly when its radius reaches it", () => {
  const draft = draftOf(survey);
  const geometry = geometryOf(draft);
  const [base] = equipment(draft, geometry, null);
  const { body, wing } = geometry;
  const [root] = wing!.stations;
  fc.assert(
    fc.property(
      fc.integer({ min: 100, max: 300 }),
      fc.integer({ min: 5, max: 60 }),
      fc.boolean(),
      (radiusMm, gapMm, reaches) => {
        const reach = (radiusMm + (reaches ? -gapMm : gapMm)) / 1000;
        const hits = airframeHits(geometry, [
          {
            ...base,
            name: "Rotor",
            kind: "motor",
            point: [root.x - 0.1, body!.width / 2 + reach, 0],
            sizeMm: [40, 40, 40],
            propDiameterMm: 2 * radiusMm,
          },
        ]);
        expect(hits.length > 0).toBe(reaches);
      }
    ),
    options(20)
  );
}, SLOW_MS);

const mugin = draftOf({
  ...DESIGNS.find(({ id }) => id === "mugin-ev350")!.choices,
  role: "survey",
  profile: "return",
  payloadMass: "1",
  outboundKm: "10",
});
const mission = resizeToMission(mugin, startsOf(mugin));

test("a harder mission never shrinks the aircraft or crowds the ailerons", () => {
  const sized = (outboundKm: number, payloadMass: number) => {
    const draft = {
      ...mission,
      choices: {
        ...mission.choices,
        outboundKm: String(outboundKm),
        payloadMass: String(payloadMass),
      },
    };
    const starts = startsOf(draft);
    expect(starts.missionStatus).toBe("ok");
    const geometry = geometryOf(starts.preview);
    const parts = equipment(
      draft,
      geometry,
      null,
      false,
      starts.preview,
      roughMasses(starts)
    );
    const [aileron] = controlSurfaces(starts.preview, geometry, parts);
    const pairs = boomPairs(parts);
    expect(pairs).toHaveLength(2);
    for (const [front] of pairs) {
      const jointEdge = Math.abs(front.point[1]) + front.jointMm! / 2000;
      expect(aileron.ends[0]).toBeGreaterThan(jointEdge);
    }
    return starts;
  };
  fc.assert(
    fc.property(
      fc.integer({ min: 5, max: 25 }),
      fc.integer({ min: 1, max: 3 }),
      fc.integer({ min: 5, max: 15 }),
      fc.integer({ min: 1, max: 3 }),
      (km, kg, moreKm, moreKg) => {
        const easy = sized(km, kg);
        const hard = sized(km + moreKm, kg + moreKg);
        expect(hard.loadedKg!).toBeGreaterThan(easy.loadedKg!);
        for (const key of ["span", "rootChord", "bodyLength", "tailplaneSpan"])
          expect(Number(hard.preview.choices[key]), key).toBeGreaterThan(
            Number(easy.preview.choices[key])
          );
      }
    ),
    options(10)
  );
}, SLOW_MS);

test("only the proportion between objective weights changes a score", () => {
  const weight = fc.integer({ min: 1, max: 20 });
  const value = fc.integer({ min: 5, max: 500 });
  const values = fc.array(value, { minLength: 5, maxLength: 5 });
  fc.assert(
    fc.property(
      weight,
      weight,
      fc.integer({ min: 2, max: 5 }),
      values,
      values,
      (mass, energy, scale, base, other) => {
        const at = (times: number) =>
          score(
            draftOf({
              "weight.mass": String(mass * times),
              "weight.energy": String(energy * times),
            }),
            base,
            other
          )!;
        expect(at(scale) / at(1)).toBeCloseTo(1, 9);
      }
    ),
    options(100)
  );
});
