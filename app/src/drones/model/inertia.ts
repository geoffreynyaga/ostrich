import type { Inertia } from "../../api/flightStability";
import { exposedArea, type Geometry } from "./designFields";
import type { Part } from "./equipment";
import { bodyWettedArea } from "./geometry";
import { normalOf, partFaces, type Face, type Point } from "./mesh";
import { isWing } from "./section";

/**
 * Airframe weight per unit area: exposed planform for the wing and tails,
 * wetted area for the body. Raymer, 6th ed., Table 15.2, p. 568, general
 * aviation, lb/ft². Only their proportions are used, never the weights.
 */
const WEIGHT_PER_AREA = { wing: 2.5, tail: 2, body: 1.4 };

interface Speck {
  kg: number;
  at: Point;
}

/** A flat face as equal masses at the middles of its triangles' sides. */
function specksOf(face: Face): Speck[] {
  return face.slice(2).flatMap((c, index) => {
    const corners: Face = [face[0], face[index + 1], c];
    const third = Math.hypot(...normalOf(corners)) / 2 / 3;
    return corners.map((a, i) => {
      const b = corners[(i + 1) % 3];
      return {
        kg: third,
        at: a.map((value, axis) => (value + b[axis]) / 2) as Point,
      };
    });
  });
}

const total = (specks: Speck[]) =>
  specks.reduce((sum, { kg }) => sum + kg, 0);

/** The airframe's mass over its surfaces, with its centre at `centre`. */
function airframe(
  geometry: Geometry,
  thickness: number,
  kg: number,
  centre: Point
): Speck[] {
  const { wing, surfaces, body } = geometry;
  const share = (id: string) => {
    if (id === "body") return WEIGHT_PER_AREA.body * bodyWettedArea(body!);
    const surface = [wing!, ...surfaces].find((part) => part.id === id)!;
    return (
      WEIGHT_PER_AREA[isWing(surface) ? "wing" : "tail"] *
      exposedArea(surface, body)
    );
  };
  const spread = partFaces({ ...geometry, features: undefined }, thickness).flatMap(({ id, faces }) => {
    const specks = faces.flatMap(specksOf);
    const scale = share(id) / total(specks);
    return specks.map((speck) => ({ ...speck, kg: speck.kg * scale }));
  });
  const scale = kg / total(spread);
  const drawn = centre.map(
    (_, axis) =>
      (spread.reduce((sum, speck) => sum + speck.kg * speck.at[axis], 0) *
        scale) /
      kg
  );
  return spread.map((speck) => ({
    kg: speck.kg * scale,
    at: speck.at.map(
      (value, axis) => value - drawn[axis] + centre[axis]
    ) as Point,
  }));
}

/**
 * Moments of inertia of the placed parts about the balance point. A part with
 * a known size counts as a solid box, and one without as a point.
 */
export function partInertia(
  parts: Part[],
  about: Point,
  geometry: Geometry,
  thickness: number
): Inertia {
  const inertia: Inertia = {
    rollKgM2: 0,
    pitchKgM2: 0,
    yawKgM2: 0,
    rollYawKgM2: 0,
  };
  const add = (kg: number, at: Point, size: Point = [0, 0, 0]) => {
    const [x, y, z] = at.map((value, axis) => value - about[axis]);
    // A solid box about its own centre: m (a² + b²) / 12.
    const [xx, yy, zz] = [x, y, z].map(
      (value, axis) => value ** 2 + size[axis] ** 2 / 12
    );
    inertia.rollKgM2 += kg * (yy + zz);
    inertia.pitchKgM2 += kg * (xx + zz);
    inertia.yawKgM2 += kg * (xx + yy);
    // Aft and up are both opposite to the body axes, so the signs cancel.
    inertia.rollYawKgM2 += kg * x * z;
  };
  for (const { kind, kg, point, sizeMm } of parts) {
    if (!kg) continue;
    if (kind === "structure")
      airframe(geometry, thickness, kg, point).forEach((speck) =>
        add(speck.kg, speck.at)
      );
    else add(kg, point, sizeMm?.map((mm) => mm / 1000) as Point | undefined);
  }
  return inertia;
}
