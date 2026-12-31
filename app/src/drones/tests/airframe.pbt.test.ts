import * as fc from "fast-check";

import { altitudeProfile, convertAltitudes } from "../model/altitudeFields";
import { boomChecks, boomTubes, suggestBooms } from "../model/boom";
import { cadAssembly } from "../model/cad";
import { cadStep } from "../model/cadStep";
import { boomsOnAileron, controlSurfaces } from "../model/controlSurfaces";
import { geometryOf } from "../model/designFields";
import survey from "../model/designs/vtol-survey.json";
import { dragHandles } from "../model/dragHandles";
import { flightModel } from "../model/energy";
import {
  balance,
  enteredAxes,
  equipment,
  placement,
  setupId,
  type Part,
} from "../model/equipment";
import { evaluate } from "../model/evaluate";
import { toText, writeChoices } from "../model/fields";
import { bodyCutAt, bodyVolume } from "../model/geometry";
import { liftsInHover, rotorArms } from "../model/hover";
import { meshOf, normalOf, partFaces, SMOOTH } from "../model/mesh";
import { batteryMove } from "../model/packaging";
import { addSection, isShaped, removeSection } from "../model/sectionEdits";
import { confirmStarts, openStarts, startsOf } from "../model/starts";
import { createStudy } from "../model/study";
import { tubeKg } from "../model/tube";
import { SOLD_TUBES } from "../model/tubeCatalogue";
import { sectionAt } from "../model/vortexLattice";
import { FLYING_WING } from "./fixtures";

const options = (numRuns: number) => ({
  numRuns,
  ...(process.env.FC_SEED ? { seed: Number(process.env.FC_SEED) } : {}),
  ...(process.env.FC_PATH ? { path: process.env.FC_PATH } : {}),
});
const draftOf = (choices: Record<string, string>) =>
  createStudy("Property", choices).draft;
const whole = (min: number, max: number) => fc.integer({ min, max });

test("a tapered wing has its closed-form area and mean chord, with or without a break", () => {
  fc.assert(
    fc.property(
      whole(10, 60),
      whole(20, 80),
      whole(20, 100),
      whole(-20, 40),
      whole(10, 90),
      (spanDm, rootCm, taperPct, sweep, share) => {
        const span = spanDm / 10;
        const root = rootCm / 100;
        const tip = (root * taperPct) / 100;
        const wing = {
          ...FLYING_WING,
          span: String(span),
          rootChord: String(root),
          tipChord: String(tip),
          sweep: String(sweep),
        };
        const plain = geometryOf(draftOf(wing));
        const broken = geometryOf(
          draftOf({
            ...wing,
            outline: "cranked",
            breakShare: String(share),
            breakChord: String(root + ((tip - root) * share) / 100),
            outerSweep: String(sweep),
          })
        );
        const taper = tip / root;
        const chord =
          ((2 / 3) * root * (1 + taper + taper ** 2)) / (1 + taper);
        const outM = ((span / 6) * (1 + 2 * taper)) / (1 + taper);
        for (const { areaM2, mac } of [plain, broken]) {
          expect(areaM2).toBeCloseTo((span * (root + tip)) / 2, 9);
          expect(mac!.chord).toBeCloseTo(chord, 9);
          expect(mac!.x).toBeCloseTo(
            outM * Math.tan((sweep * Math.PI) / 180),
            9
          );
        }
      }
    ),
    options(100)
  );
});

const PLANE = {
  ...FLYING_WING,
  layout: "conventional",
  bodyShape: "sections",
  bodyLength: "1.6",
  bodyWidth: "0.16",
  bodyHeight: "0.2",
  bodyNose: "0.5",
  tailplaneSpan: "0.6",
  tailplaneRoot: "0.15",
  tailplaneTip: "0.15",
  tailplaneSweep: "0",
  tailplanePosition: "0.9",
  finSpan: "0.3",
  finRoot: "0.15",
  finTip: "0.15",
  finSweep: "0",
  finPosition: "0.9",
};

const size = whole(20, 100);
const cut = fc.tuple(size, size, whole(0, 100), whole(-20, 20));
/** Text of a body whose second section is the widest and tallest. */
const bodies = fc
  .tuple(cut, whole(0, 100), cut, cut)
  .map(([nose, corner, third, tail]) =>
    [
      [0, ...nose],
      [30, 100, 100, corner, 0],
      [65, ...third],
      [100, ...tail],
    ]
      .map((row) => row.join(" "))
      .join("; ")
  );

test("any drawn body encloses its volume, exports as a closed solid and can be edited back", () => {
  const shaped = (choices: Record<string, string>) => {
    const draft = draftOf(choices);
    const geometry = geometryOf(draft);
    const { body } = geometry;
    if (!isShaped(body)) throw Error("No cross-sections.");
    return { draft, geometry, body };
  };
  fc.assert(
    fc.property(bodies, whole(0, 2), (bodySections, index) => {
      const { draft, geometry, body } = shaped({ ...PLANE, bodySections });
      const { faces } = partFaces(geometry, 0.12, SMOOTH).find(
        ({ id }) => id === "body"
      )!;
      // The divergence theorem over outward faces.
      const enclosed = faces.reduce(
        (sum, face) =>
          sum +
          normalOf(face).reduce((dot, n, axis) => dot + n * face[0][axis], 0) /
            6,
        0
      );
      expect(Math.abs(enclosed / bodyVolume(body) - 1)).toBeLessThan(0.02);
      for (let along = 0; along <= 1.6; along += 0.05)
        expect(bodyCutAt(body, along).width).toBeLessThanOrEqual(0.16 + 1e-9);
      const assembly = cadAssembly({ draft, geometry, parts: [], issues: [] });
      expect(() => cadStep(assembly)).not.toThrow();

      const added = shaped(addSection(draft, body, index).choices);
      const [from, to] = [index, index + 1].map((i) => body.sections[i].at);
      const between = ((from + to) / 2) * body.length;
      expect(bodyCutAt(added.body, between).width).toBeCloseTo(
        bodyCutAt(body, between).width,
        4
      );
      const back = shaped(
        removeSection(added.draft, added.body, index + 1).choices
      );
      expect(bodyVolume(back.body)).toBeCloseTo(bodyVolume(body), 5);
    }),
    options(25)
  );
}, 30_000);

test("a dragged handle follows the pointer on every kind of aircraft", () => {
  const tails = {
    boomSpacing: "0.8",
    boomFinSpan: "0.25",
    boomFinRoot: "0.2",
    boomFinTip: "0.15",
    boomFinSweep: "10",
    vTailSpan: "0.8",
    vTailRoot: "0.2",
    vTailTip: "0.15",
    vTailSweep: "10",
    vTailPosition: "0.9",
    vTailAngle: "40",
    boomFinPosition: "0.9",
    foreplaneSpan: "0.8",
    foreplaneRoot: "0.2",
    foreplaneTip: "0.15",
    foreplaneSweep: "5",
    foreplanePosition: "0.4",
  };
  const three = {
    outline: "three",
    breakShare: "40",
    breakChord: "0.3",
    outerSweep: "5",
    break2Share: "80",
    break2Chord: "0.25",
    panel3Sweep: "20",
    panel3Dihedral: "15",
  };
  fc.assert(
    fc.property(
      fc.constantFrom<Record<string, string>>(
        {},
        three,
        { layout: "canard" },
        { tail: "v" },
        { tail: "inverted-u" },
        { tail: "inverted-v" }
      ),
      fc.nat(),
      whole(5, 40),
      fc.boolean(),
      (kind, pick, mm, back) => {
        const draft = draftOf({ ...survey, ...tails, ...kind });
        const handles = (of: typeof draft) => dragHandles(of, geometryOf(of));
        const drags = handles(draft).flatMap(({ id, at, axes }) =>
          axes.map((axis) => ({ id, at, axis }))
        );
        const { id, at, axis } = drags[pick % drags.length];
        const metres = (back ? -mm : mm) / 1000;
        const moved = handles(writeChoices(draft, axis.to(metres))).find(
          (handle) => handle.id === id
        )!;
        const along = "xyz".indexOf(axis.along);
        // Entries are rounded, so the handle lands within a few millimetres.
        expect(
          Math.abs(moved.at[along] - at[along] - metres),
          `${id}, ${axis.label}`
        ).toBeLessThan(0.003);
      }
    ),
    options(100)
  );
});

const LAUNCHES = {
  runway: { launch: "catapult", landing: "net" },
  vtol: {
    launch: "vtol",
    lift: "separate",
    propellerStop: "clear",
    gearClearance: "50",
  },
};

/** An aircraft with that tail, every estimate and position confirmed. */
function boomed(launch: keyof typeof LAUNCHES, tail: string) {
  const open = draftOf({
    role: "survey",
    profile: "return",
    layout: "conventional",
    usableShare: "80",
    packEfficiency: "95",
    ...LAUNCHES[launch],
    tail,
  });
  const known = confirmStarts(open, openStarts(open, startsOf(open)));
  const result = evaluate(known);
  const parts = equipment(
    known,
    geometryOf(known),
    result.status === "ok" ? result : null
  );
  return writeChoices(known, {
    ...Object.assign(
      {},
      ...parts
        .filter(({ provisional }) => provisional)
        .map((part) => placement(part.id, part.point, enteredAxes(part)))
    ),
    equipmentSetup: setupId(known),
  });
}

test("one distance places the whole tail on its booms, and the aircraft closes and exports", () => {
  const known = new Map<string, ReturnType<typeof boomed>>();
  fc.assert(
    fc.property(
      fc.constantFrom("runway" as const, "vtol" as const),
      fc.constantFrom("u", "inverted-u", "inverted-v", "leaning"),
      whole(90, 130),
      (launch, tail, spacingCm) => {
        const key = `${launch} ${tail}`;
        const base = known.get(key) ?? boomed(launch, tail);
        known.set(key, base);
        expect(evaluate(base).status).toBe("ok");
        const half = spacingCm / 200;
        const draft = writeChoices(base, { boomSpacing: toText(2 * half) });
        const geometry = geometryOf(draft);
        const parts = equipment(draft, geometry, null);
        const { surfaces, booms } = geometry;
        const plane = surfaces.find(({ vertical }) => !vertical)!;
        expect(plane.stations.at(-1)!.y).toBeCloseTo(half, 6);
        for (const { pairY } of surfaces.filter(({ vertical }) => vertical))
          expect(pairY).toBeCloseTo(half, 6);
        for (const { point } of parts.filter(liftsInHover))
          expect(Math.abs(point[1])).toBeCloseTo(half, 6);
        const tubes = boomTubes(parts, booms);
        expect(tubes).toHaveLength(2);
        for (const { from, to } of tubes) {
          expect(Math.abs(from[1])).toBeCloseTo(half, 6);
          expect(to[0]).toBeCloseTo(booms!.toX, 6);
          expect(to[2]).toBeCloseTo(booms!.z, 6);
        }
        expect(
          meshOf(geometry, geometry.thickness!).flat(2).every(Number.isFinite)
        ).toBe(true);
        const assembly = cadAssembly({ draft, geometry, parts, issues: [] });
        expect(() => cadStep(assembly)).not.toThrow();
      }
    ),
    options(25)
  );
}, 60_000);

test("the suggested boom is the lightest that passes, and never lighter for a harder load", () => {
  const draft = draftOf(survey);
  const geometry = geometryOf(draft);
  const wing = geometry.wing!;
  const parts = equipment(draft, geometry, null);
  const suggested = (benchKg: number, furtherM: number) => {
    const loaded = parts.map((part): Part => {
      if (part.kind !== "lift") return part;
      const [x, y, z] = part.point;
      return {
        ...part,
        benchKg,
        point: [x + (x < 0 ? -furtherM : furtherM), y, z],
      };
    });
    const [best] = suggestBooms(loaded, wing, geometry.thickness);
    const kg = best ? tubeKg(best.tube, 1) : Infinity;
    const xs = loaded.filter(liftsInHover).map(({ point }) => point[0]);
    const lengthM = Math.max(...xs) - Math.min(...xs);
    const arms = rotorArms(loaded, wing);
    if (best) expect(boomChecks(best.tube, arms, loaded).passes).toBe(true);
    for (const tube of SOLD_TUBES)
      if (tubeKg(tube, 1) < kg - 1e-9 && tube.longestM >= lengthM)
        expect(boomChecks(tube, arms, loaded).passes).toBe(false);
    return kg;
  };
  fc.assert(
    fc.property(
      whole(10, 300),
      whole(0, 200),
      whole(0, 100),
      whole(0, 100),
      (thrust, reachMm, more, further) => {
        const easy = suggested(thrust / 10, reachMm / 1000);
        const hard = suggested(
          (thrust + more) / 10,
          (reachMm + further) / 1000
        );
        expect(hard).toBeGreaterThanOrEqual(easy);
      }
    ),
    options(100)
  );
});

test("a blank aileron stays on the wing and clear of the lift booms wherever they are", () => {
  const { spanM } = geometryOf(draftOf(survey));
  const half = spanM! / 2;
  fc.assert(
    fc.property(whole(15, 100), whole(15, 40), (outPct, chordPct) => {
      const outMm = String((outPct / 100) * half * 1000);
      const draft = draftOf({
        ...survey,
        "equipment.lift1.y": `-${outMm}`,
        "equipment.lift3.y": outMm,
        ctrlAileronChordPct: String(chordPct),
      });
      const geometry = geometryOf(draft);
      const parts = equipment(draft, geometry, null);
      const controls = controlSurfaces(draft, geometry, parts);
      expect(boomsOnAileron(controls, parts)).toBeNull();
      const { ends, hinge } = controls.find(({ id }) => id === "aileron")!;
      expect(ends[1] - ends[0]).toBeGreaterThanOrEqual(0.05 * half - 1e-9);
      expect(ends[1]).toBeLessThanOrEqual(half);
      ends.forEach((y, i) => {
        const { x, chord } = sectionAt(geometry.wing!, y);
        expect(hinge![i][0]).toBeCloseTo(x + (1 - chordPct / 100) * chord, 9);
      });
    }),
    options(100)
  );
});

test("a flight conflicts with its ceiling exactly when it is higher, in any unit or reference", () => {
  const datum = fc.constantFrom("launch", "sea");
  fc.assert(
    fc.property(
      whole(0, 2000),
      whole(2100, 6000),
      whole(2100, 6000),
      datum,
      datum,
      (launchElevation, ceiling, cruise, ceilingDatum, cruiseDatum) => {
        const above = (height: number, from: string) =>
          from === "sea" ? height - launchElevation : height;
        const limitM = above(ceiling, ceilingDatum);
        const heightM = above(cruise, cruiseDatum);
        fc.pre(limitM !== heightM);
        const metres = draftOf({
          profile: "one-way",
          launchElevation: String(launchElevation),
          ceiling: String(ceiling),
          ceilingDatum,
          cruiseDatum,
          outboundAltitude: String(cruise),
        });
        const feet = writeChoices(metres, convertAltitudes(metres, "ft"));
        expect(Number(feet.choices.ceiling) * 0.3048).toBeCloseTo(ceiling, 3);
        for (const draft of [metres, feet]) {
          const profile = altitudeProfile(draft);
          expect(profile.phases[0].heightM).toBeCloseTo(heightM, 3);
          expect(profile.conflicts.length > 0).toBe(heightM > limitM);
        }
        const again = writeChoices(feet, convertAltitudes(feet, "m"));
        expect(again.choices).toMatchObject(metres.choices);
      }
    ),
    options(150)
  );
});

test("losses, headwind and the reserve scale the battery energy as physics requires", () => {
  const flown = (changes: Record<string, string>, batteryKg = 4) => {
    const model = flightModel(draftOf({ ...FLYING_WING, ...changes }));
    const result =
      typeof model === "function" ? model(10, batteryKg) : model;
    if (result.status !== "ok") throw new Error(JSON.stringify(result));
    return result;
  };
  fc.assert(
    fc.property(
      whole(10, 80),
      whole(50, 100),
      whole(0, 40),
      whole(5, 40),
      (km, efficiency, headwind, reserve) => {
        const trip = {
          outboundKm: String(km),
          returnKm: String(km),
          reserveShare: String(reserve),
        };
        const [still] = flown(trip).packs;
        const [lossy] = flown({
          ...trip,
          packEfficiency: String(efficiency),
        }).packs;
        expect((lossy.drawnWh * efficiency) / 100).toBeCloseTo(
          still.drawnWh,
          6
        );
        const [windy] = flown({ ...trip, headwind: String(headwind) }).packs;
        // The cruise speed is 72 km/h.
        still.phases.forEach((phase, i) =>
          expect(
            (windy.phases[i].levelWh * (72 - headwind)) / 72
          ).toBeCloseTo(phase.levelWh, 6)
        );
        // 200 Wh/kg, of which 80% may be used.
        const least = still.drawnWh / (1 - reserve / 100) / (200 * 0.8);
        const covered = (batteryKg: number) =>
          flown(trip, batteryKg).checks.find(({ id }) => id === "reserve")!
            .passed;
        expect(covered(least * 1.001)).toBe(true);
        expect(covered(least * 0.999)).toBe(false);
      }
    ),
    options(60)
  );
});

test("the advised battery position puts the balance on target from anywhere", () => {
  const launchOf = (batteryMm: number) => {
    const draft = draftOf({
      ...survey,
      "equipment.battery.x": String(batteryMm),
    });
    const result = evaluate(draft);
    if (result.status !== "ok") throw Error(result.status);
    const geometry = geometryOf(draft);
    const loads = [false, true].map((landing) =>
      equipment(draft, geometry, result, landing)
    );
    return {
      draft,
      geometry,
      loads,
      result,
      cgMm: balance(loads[0])![0] * 1000,
    };
  };
  fc.assert(
    fc.property(whole(-250, 450), (fromMm) => {
      const { draft, geometry, loads, result, cgMm } = launchOf(fromMm);
      const move = batteryMove(draft, geometry, loads);
      if (!move || move === "blocked") throw Error("No move.");
      const after = launchOf(move.toMm);
      expect(after.cgMm - cgMm).toBeCloseTo(
        (move.byMm * result.batteryKg) / result.takeoffKg,
        6
      );
      // The usual target is 23% of the mean chord behind its leading edge.
      const { x, chord } = geometry.mac!;
      expect(after.cgMm).toBeCloseTo((x + 0.23 * chord) * 1000, 3);
    }),
    options(25)
  );
}, 30_000);
