import * as fc from "fast-check";
import { expect, test } from "vitest";
import type { Condition } from "../src/neuralfoil";
import {
  type Coordinates,
  type KulfanParameters,
  SCALAR_OUTPUT_KEYS,
  cosspace,
  expectAllClose,
  getSmallModel,
  kulfanToCoordinates,
  makeCondition,
  mirrorCoordinates,
  resampleCoordinates,
  rotateCoordinates,
  scaleCoordinates,
  translateCoordinates,
} from "./helpers";

const small = getSmallModel();
const between = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true });
const powerOfTen = (min: number, max: number) =>
  between(min, max).map((exponent) => 10 ** exponent);

/** Cambered and symmetric sections, with closed and blunt trailing edges. */
const shapes: fc.Arbitrary<KulfanParameters> = fc
  .record({
    thickness: fc.array(between(0.12, 0.3), { minLength: 8, maxLength: 8 }),
    camber: fc.oneof(fc.constant(0), between(-0.08, 0.08)),
    teThickness: between(0, 0.02),
  })
  .map(({ thickness, camber, teThickness }) => ({
    upperWeights: thickness.map((t) => t + camber),
    lowerWeights: thickness.map((t) => camber - t),
    leadingEdgeWeight: camber,
    teThickness,
  }));
const sections = shapes.map((shape) => kulfanToCoordinates(shape, 60));

const conditions: fc.Arbitrary<Condition> = fc.record({
  alphaDeg: between(-12, 12),
  reynolds: powerOfTen(4.5, 8),
  mach: between(0, 0.7),
  nCrit: between(1, 14),
  xtrUpper: between(0, 1),
  xtrLower: between(0, 1),
});

const options = {
  numRuns: 100,
  ...(process.env.FC_SEED ? { seed: Number(process.env.FC_SEED) } : {}),
  ...(process.env.FC_PATH ? { path: process.env.FC_PATH } : {}),
};

test("a prediction does not depend on how the section is drawn", () => {
  fc.assert(
    fc.property(
      sections,
      conditions,
      between(-30, 30),
      powerOfTen(-2, 3),
      between(-5, 5),
      (section, at, turnDeg, scale, shift) => {
        const base = small(section)(at);
        const drawn = scaleCoordinates(
          rotateCoordinates(section, turnDeg, 0.25, 0),
          scale,
          0.25,
          0
        );
        const turned = small(drawn)({
          ...at,
          alphaDeg: at.alphaDeg + turnDeg,
          reynolds: at.reynolds / scale,
        });
        for (const key of SCALAR_OUTPUT_KEYS)
          expectAllClose(turned[key], base[key], { rtol: 1e-6, atol: 1e-7, label: key });

        // Moments are taken about x = 0.25, so only they change with position.
        const moved = small(translateCoordinates(section, shift, shift))(at);
        expectAllClose(moved.cl, base.cl, { rtol: 1e-6, atol: 1e-7, label: "moved cl" });
        expectAllClose(moved.cd, base.cd, { rtol: 1e-6, label: "moved cd" });
      }
    ),
    options
  );
});

test("a mirrored section at the opposite angle has opposite lift and moment and equal drag", () => {
  fc.assert(
    fc.property(sections, conditions, (section, at) => {
      const a = small(section)(at);
      const b = small(mirrorCoordinates(section))({
        ...at,
        alphaDeg: -at.alphaDeg,
        xtrUpper: at.xtrLower,
        xtrLower: at.xtrUpper,
      });
      const close = { rtol: 0, atol: 1e-9 };
      expectAllClose(b.cl, -a.cl, close);
      expectAllClose(b.cm, -a.cm, close);
      expectAllClose(b.cd, a.cd, close);
      expectAllClose(b.confidence, a.confidence, close);
      expectAllClose(b.upperTransition, a.lowerTransition, close);
      expectAllClose(b.lowerTransition, a.upperTransition, close);
    }),
    options
  );
});

test("any flow condition gives finite results within their physical limits", () => {
  const anyFlow = fc.record({
    alphaDeg: between(-180, 180),
    reynolds: powerOfTen(2, 10),
    mach: between(0, 3),
    nCrit: between(0, 20),
    xtrUpper: between(0, 1),
    xtrLower: between(0, 1),
  });
  fc.assert(
    fc.property(sections, anyFlow, (section, at) => {
      const result = small(section)(at);
      expect(Number.isFinite(result.cl) && Number.isFinite(result.cm)).toBe(true);
      expect(Number.isFinite(result.cd)).toBe(true);
      expect(result.cd).toBeGreaterThan(0);
      for (const key of ["confidence", "upperTransition", "lowerTransition"] as const) {
        expect(result[key], key).toBeGreaterThanOrEqual(0);
        expect(result[key], key).toBeLessThanOrEqual(1);
      }
    }),
    options
  );
});

test("a complete section is accepted and the same section damaged is rejected", () => {
  const surfaces = ["upper", "lower"] as const;
  const notFinite = fc.constantFrom(NaN, Infinity, -Infinity);
  const replace = (values: readonly number[], at: number, value: number) =>
    values.map((v, i) => (i === at ? value : v));
  const damages = fc.oneof(
    // The short surface still runs from the nose to the trailing edge.
    fc
      .record({ side: fc.constantFrom(...surfaces), points: fc.integer({ min: 2, max: 11 }) })
      .map(({ side, points }) => (c: Coordinates): Coordinates => {
        const short = resampleCoordinates(c, cosspace(0, 1, points));
        return side === "upper"
          ? { ...c, upperX: short.upperX, upperY: short.upperY }
          : { ...c, lowerX: short.lowerX, lowerY: short.lowerY };
      }),
    fc
      .record({
        axis: fc.constantFrom("upperX", "upperY", "lowerX", "lowerY"),
        at: fc.nat(11),
        value: notFinite,
      })
      .map(({ axis, at, value }) => (c: Coordinates): Coordinates => ({
        ...c,
        [axis]: replace(c[axis as keyof Coordinates], at, value),
      })),
    fc
      .constantFrom("upperX", "upperY", "lowerX", "lowerY")
      .map((axis) => (c: Coordinates): Coordinates => ({
        ...c,
        [axis]: c[axis as keyof Coordinates].slice(0, -1),
      })),
    fc.constant((c: Coordinates): Coordinates => ({
      upperX: c.lowerX,
      upperY: c.lowerY,
      lowerX: c.upperX,
      lowerY: c.upperY,
    })),
    fc.constant((c: Coordinates): Coordinates => ({
      upperX: [...c.upperX].reverse(),
      upperY: [...c.upperY].reverse(),
      lowerX: [...c.lowerX].reverse(),
      lowerY: [...c.lowerY].reverse(),
    })),
    between(0.001, 0.1).map((gap) => (c: Coordinates): Coordinates => ({
      ...c,
      lowerX: replace(c.lowerX, 0, gap),
    }))
  );
  fc.assert(
    fc.property(shapes, fc.integer({ min: 12, max: 60 }), damages, (shape, points, damage) => {
      const section = kulfanToCoordinates(shape, points);
      expect(() => small(section)).not.toThrow();
      expect(() => small(damage(section))).toThrow();
    }),
    { ...options, numRuns: 300 }
  );
});

test("a flow condition outside its physical limits is rejected", () => {
  const notFinite = fc.constantFrom(NaN, Infinity, -Infinity);
  const negative = between(-1e6, -1e-6);
  const outsideChord = fc.oneof(notFinite, negative, between(1.000001, 10));
  const invalid = fc.oneof(
    notFinite.map((alphaDeg) => ({ alphaDeg })),
    fc.oneof(notFinite, negative, fc.constant(0)).map((reynolds) => ({ reynolds })),
    fc.oneof(notFinite, negative).map((mach) => ({ mach })),
    fc.oneof(notFinite, negative).map((nCrit) => ({ nCrit })),
    outsideChord.map((xtrUpper) => ({ xtrUpper })),
    outsideChord.map((xtrLower) => ({ xtrLower }))
  );
  fc.assert(
    fc.property(sections, invalid, (section, change) => {
      expect(() => small(section)(makeCondition(change))).toThrow();
    }),
    options
  );
});
