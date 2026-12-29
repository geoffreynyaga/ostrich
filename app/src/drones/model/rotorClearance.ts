import {
  FOREPLANE,
  FRONT_WING,
  frontWingOf,
  TAILPLANE,
  type Geometry,
} from "./designFields";
import { circleToPolygonMm, halfSurfacePolygon } from "./discGeometry";
import type { Draft } from "./study";
import { aileronSpan, boomBands, boomGapM } from "./aileronSpan";
import { drawnSize, ROTOR_GAP, type Part } from "./equipment";
import { bodyLoop } from "./geometry";
import { drawnDiscClashes } from "./packaging";
import { discsOf } from "./propellerClearance";
import { MM_PER_M } from "./tube";

/** Minimum horizontal clearances from level lift propeller discs to wing, body and tailplane. */
export function clearancesExport(geometry: Geometry, parts: Part[]) {
  const { wing, body, surfaces } = geometry;
  if (!wing) return null;
  const levelDiscs = parts.flatMap((part) => {
    const sizeMm = drawnSize(part);
    const propDiameterMm =
      part.propDiameterMm ?? part.estimate?.propDiameterMm ?? null;
    return discsOf({ ...part, sizeMm, propDiameterMm }).filter(
      ({ axis }) => axis === 2
    );
  });
  if (!levelDiscs.length) return { liftPropeller: null };

  const wingPoly = halfSurfacePolygon(wing);
  const bodyPoly = body ? bodyLoop(body) : null;
  const tail = surfaces.find(({ id }) => id === TAILPLANE.id) ?? null;
  const front = frontWingOf(geometry);
  const tailPoly = tail ? halfSurfacePolygon(tail) : null;

  const minOver = (poly: [number, number][]) =>
    Math.min(
      ...levelDiscs.map(({ centre, radius }) =>
        circleToPolygonMm(centre[0], Math.abs(centre[1]), radius, poly)
      )
    );

  return {
    liftPropeller: {
      wing: minOver(wingPoly),
      body: bodyPoly ? minOver(bodyPoly) : null,
      tail: tailPoly ? minOver(tailPoly) : null,
      ...(front && { frontWing: minOver(halfSurfacePolygon(front)) }),
    },
  };
}

/** Projected disc gaps include estimates, so these are layout warnings only.
 * The three-dimensional intersection test remains separate. */
export function rotorWarnings(geometry: Geometry, parts: Part[], draft: Draft) {
  const warnings = drawnDiscClashes(parts).map(({ message }) => message);
  if (!geometry.wing) return warnings;
  const half = geometry.wing.stations.at(-1)!.y;
  const [inner, outer] = aileronSpan(draft, geometry, parts).map(
    (pct) => (pct * half) / 100
  );
  const targetGap = boomGapM(draft);
  for (const {
    ids,
    span: [lo, hi],
  } of boomBands(parts)) {
    const gap = Math.max(inner - hi, lo - outer);
    const y = parts.find((part) => part.id === ids[0])!.point[1];
    if (gap < targetGap - 1e-9)
      warnings.push(
        `${y < 0 ? "Left" : "Right"} boom fitting needs ${((targetGap - gap) * 1000).toFixed(1)} mm more space for the rib and aileron or elevon clearance. Review the motor positions and control span.`
      );
  }
  const outlines: [string, [number, number][]][] = [
    [geometry.wing.label.toLowerCase(), halfSurfacePolygon(geometry.wing)],
  ];
  if (geometry.body) outlines.push(["body", bodyLoop(geometry.body)]);
  for (const surface of geometry.surfaces) {
    if ([TAILPLANE.id, FOREPLANE.id, FRONT_WING.id].includes(surface.id))
      outlines.push([surface.label.toLowerCase(), halfSurfacePolygon(surface)]);
  }
  for (const part of parts) {
    const discs = discsOf({
      ...part,
      sizeMm: drawnSize(part),
      propDiameterMm:
        part.propDiameterMm ?? part.estimate?.propDiameterMm ?? null,
    });
    for (const {
      axis,
      centre: [x, y],
      radius,
    } of discs) {
      if (axis !== 2) continue;
      const target = radius * ROTOR_GAP * MM_PER_M;
      for (const [name, outline] of outlines) {
        const gap = circleToPolygonMm(x, Math.abs(y), radius, outline);
        if (gap < target - 1e-6)
          warnings.push(
            `${part.name} to ${name} in plan view: ${gap.toFixed(1)} mm gap, ${target.toFixed(1)} mm target.`
          );
      }
    }
  }
  return warnings;
}
