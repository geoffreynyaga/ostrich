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

export interface RotorWarning {
  /** What it is about. A left and a right part with one problem are one entry. */
  parts: string;
  problem: string;
}

const PAIR = /^(.*), (front|rear) left( outer)?$/;

/** "Rear lift motors" for the left and right one, and other names as they are. */
function namesOf(names: string[]): string {
  const left = new Set(names);
  const said = names.flatMap((name) => {
    if (!left.has(name)) return [];
    const pair = PAIR.exec(name);
    const twin = pair && name.replace(" left", " right");
    if (!twin || !left.has(twin)) return name;
    left.delete(twin);
    const [, kind, end, outer = ""] = pair;
    return `${end[0].toUpperCase()}${end.slice(1)}${outer} ${kind.toLowerCase()}s`;
  });
  return new Intl.ListFormat("en-GB").format(said);
}

/** Projected disc gaps include estimates, so these are layout warnings only.
 * The three-dimensional intersection test remains separate. */
export function rotorWarnings(
  geometry: Geometry,
  parts: Part[],
  draft: Draft
): RotorWarning[] {
  const found = new Map<string, string[]>();
  const report = (name: string, problem: string) =>
    found.set(problem, [...(found.get(problem) ?? []), name]);
  const warnings = () =>
    [...found].map(([problem, names]) => ({ parts: namesOf(names), problem }));
  const nameOf = (id: string) => parts.find((part) => part.id === id)!.name;

  for (const {
    ids: [a, b],
  } of drawnDiscClashes(parts))
    report(nameOf(b), `Overlaps the propeller of ${nameOf(a).toLowerCase()}`);
  if (!geometry.wing) return warnings();
  const half = geometry.wing.stations.at(-1)!.y;
  const [inner, outer] = aileronSpan(draft, geometry, parts).map(
    (pct) => (pct * half) / 100
  );
  const targetGap = boomGapM(draft);
  for (const {
    side,
    span: [lo, hi],
  } of boomBands(parts, geometry.booms)) {
    const gap = Math.max(inner - hi, lo - outer);
    if (gap < targetGap - 1e-9)
      report(
        `${side} boom fitting`,
        `Needs ${((targetGap - gap) * 1000).toFixed(1)} mm more to the aileron or elevon`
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
          report(
            part.name,
            `${
              gap < 0
                ? `Over the ${name} by ${(-gap).toFixed(1)} mm`
                : `${gap.toFixed(1)} mm from the ${name}`
            }, needs ${target.toFixed(1)} mm clear`
          );
      }
    }
  }
  return warnings();
}
