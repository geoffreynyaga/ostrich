/**
 * Geometry of straight-edged lifting surfaces and a body.
 *
 * Axes: x runs aft from the wing root leading edge, y runs out along the
 * right half-span, and z runs up. Lengths are metres and areas square metres.
 * Span is measured flat, so dihedral tilts a panel without shortening its
 * plan view.
 */

/** A chord along the flight direction, `x` being its leading edge. */
export interface Station {
  y: number;
  x: number;
  chord: number;
  /** Height above the root, from the dihedral of every panel inboard. */
  z: number;
}

const DEGREES = Math.PI / 180;

/** Stations from root to tip, for panels swept and tilted in degrees. */
export function stationsOf(
  root: { x: number; chord: number; y?: number; z?: number },
  panels: {
    y: number;
    chord: number;
    sweepDeg: number;
    dihedralDeg?: number;
  }[]
): Station[] {
  const stations: Station[] = [{ y: 0, z: 0, ...root }];
  panels.forEach(({ y, chord, sweepDeg, dihedralDeg = 0 }) => {
    const inner = stations[stations.length - 1];
    stations.push({
      y,
      chord,
      x: inner.x + (y - inner.y) * Math.tan(sweepDeg * DEGREES),
      z: inner.z + (y - inner.y) * Math.tan(dihedralDeg * DEGREES),
    });
  });
  return stations;
}

/** The two stations around `y`. The tip panel carries on beyond the tip. */
function panelAt(stations: Station[], y: number): [Station, Station] {
  const found = stations.findIndex((station) => station.y >= y - 1e-9);
  const index = found < 0 ? stations.length - 1 : Math.max(1, found);
  return [stations[index - 1], stations[index]];
}

/** The section at `y`, on the straight edges between stations. */
export function stationAt(stations: Station[], y: number): Station {
  const [a, b] = panelAt(stations, y);
  const share = (y - a.y) / (b.y - a.y);
  return {
    y,
    x: a.x + share * (b.x - a.x),
    chord: a.chord + share * (b.chord - a.chord),
    z: a.z + share * (b.z - a.z),
  };
}

const tiltOf = (a: Station, b: Station) => Math.atan2(b.z - a.z, b.y - a.y);

/** Dihedral in radians of the panel at `y`. At a break it is the inner one. */
export const tiltAt = (stations: Station[], y: number): number =>
  tiltOf(...panelAt(stations, y));

/** Dihedral of each panel from root to tip, in degrees. */
export const panelTiltsDeg = (stations: Station[]): number[] =>
  stations.slice(1).map((outer, i) => tiltOf(stations[i], outer) / DEGREES);

/** Stations and dihedral as the shared vortex lattice takes them. */
export function latticeShape(stations: Station[]) {
  const tilts = panelTiltsDeg(stations);
  return {
    dihedralDeg: tilts[0],
    stations: stations.map(({ y, x, chord }, i) => ({
      y,
      x,
      chord,
      ...(i > 0 && { dihedralDeg: tilts[i - 1] }),
    })),
  };
}

/** Stations inside the tip where the dihedral changes. */
export const bendsOf = (stations: Station[]): Station[] =>
  stations.filter(
    (at, i) =>
      i > 0 &&
      i < stations.length - 1 &&
      Math.abs(tiltOf(stations[i - 1], at) - tiltOf(at, stations[i + 1])) > 1e-9
  );

/** The part of a half wing from one distance out to another. */
export const stationsBetween = (
  stations: Station[],
  from: number,
  to: number
): Station[] => [
  stationAt(stations, from),
  ...stations.filter(({ y }) => y > from + 1e-9 && y < to - 1e-9),
  stationAt(stations, to),
];

/** Sums `part` over the panels lying outboard of `fromY`. */
function overPanels(
  stations: Station[],
  fromY: number,
  part: (inner: Station, outer: Station, width: number) => number
): number {
  let total = 0;
  for (let index = 1; index < stations.length; index += 1) {
    const inner = stations[index - 1];
    const outer = stations[index];
    if (outer.y > fromY) {
      const share = Math.max(0, (fromY - inner.y) / (outer.y - inner.y));
      const cut = {
        y: Math.max(inner.y, fromY),
        x: inner.x + share * (outer.x - inner.x),
        chord: inner.chord + share * (outer.chord - inner.chord),
        z: inner.z + share * (outer.z - inner.z),
      };
      total += part(cut, outer, outer.y - cut.y);
    }
  }
  return total;
}

/** Plan area of one side, outboard of `fromY`. Exact for straight edges. */
export const sideArea = (stations: Station[], fromY = 0): number =>
  overPanels(
    stations,
    fromY,
    (inner, outer, width) => ((inner.chord + outer.chord) / 2) * width
  );

/** Distance of the area's centre from the root, along the span. */
export const areaHeight = (stations: Station[]): number =>
  overPanels(
    stations,
    0,
    (inner, outer, width) =>
      (width / 6) *
      (inner.y * (2 * inner.chord + outer.chord) +
        outer.y * (inner.chord + 2 * outer.chord))
  ) / sideArea(stations);

/**
 * Mean aerodynamic chord and its leading edge, from the exact integrals of
 * c² and c·x over each straight panel divided by the area.
 */
export function meanChord(stations: Station[]): { chord: number; x: number } {
  const area = sideArea(stations);
  const chordSquared = overPanels(
    stations,
    0,
    (a, b, width) =>
      (width / 3) * (a.chord ** 2 + a.chord * b.chord + b.chord ** 2)
  );
  const moment = overPanels(
    stations,
    0,
    (a, b, width) =>
      (width / 6) *
      (2 * a.chord * a.x + a.chord * b.x + b.chord * a.x + 2 * b.chord * b.x)
  );
  return { chord: chordSquared / area, x: moment / area };
}

/** Area of one side outboard of `fromY`, measured along each tilted panel. */
export const trueSideArea = (stations: Station[], fromY = 0): number =>
  overPanels(
    stations,
    fromY,
    (inner, outer, width) =>
      ((inner.chord + outer.chord) / 2) * Math.hypot(width, outer.z - inner.z)
  );

/** One cross-section of a body: a rectangle with rounded corners. */
export interface BodySection {
  /** Distance from the front, as a share of the body length. */
  at: number;
  /** Share of the widest point. */
  width: number;
  /** Share of the tallest point. */
  height: number;
  /** Corner radius over half the shorter side. 0 is square, 1 is round. */
  corner: number;
  /** Middle of the section above the wing root, over the tallest height. */
  rise: number;
}

/** Lengths in metres, with `noseX` where the front is. */
export interface BodyLine {
  noseX: number;
  length: number;
  width: number;
  height: number;
  /** From front to back. Left out for a body that is one ellipsoid. */
  sections?: BodySection[];
  /** Flat rear face for a centreline petrol pusher. */
  firewall?: { width: number; height: number };
}

/** The body cut across at one place, in metres. */
export interface BodyCut {
  width: number;
  height: number;
  /** Null for an ellipse. */
  radius: number | null;
  /** Height of its middle above the wing root. */
  centre: number;
}

/**
 * A smooth curve through points that never overshoots them, so equal
 * neighbours stay level. Fritsch and Butland, 1984, with one-sided ends.
 */
function curveAt(points: [number, number][], x: number): number {
  const last = points.length - 1;
  const steps = points
    .slice(1)
    .map(([to, value], i) => (value - points[i][1]) / (to - points[i][0]));
  const wide = (i: number) => points[i + 1][0] - points[i][0];
  const slope = (i: number) => {
    if (i === 0) return steps[0];
    if (i === last) return steps[last - 1];
    const [before, after] = [steps[i - 1], steps[i]];
    if (before * after <= 0) return 0;
    const share = (1 + wide(i) / (wide(i - 1) + wide(i))) / 3;
    return (before * after) / (share * after + (1 - share) * before);
  };
  const next = points.findIndex(([at], i) => i > 0 && x <= at);
  const i = next < 0 ? last - 1 : next - 1;
  const h = wide(i);
  const t = (x - points[i][0]) / h;
  return (
    (1 + 2 * t) * (1 - t) ** 2 * points[i][1] +
    t * (1 - t) ** 2 * h * slope(i) +
    t ** 2 * (3 - 2 * t) * points[i + 1][1] +
    t ** 2 * (t - 1) * h * slope(i + 1)
  );
}

/** The cross-section `along` metres from the front, clamped to the body. */
export function bodyCutAt(body: BodyLine, along: number): BodyCut {
  const { length } = body;
  const at = Math.min(1, Math.max(0, along / length));
  const original = profileCut(body, at);
  if (!body.firewall || at <= 0.5) return original;
  // Blend only the aft half into the flat face. The original section entries
  // remain available when the user moves the engine back to the nose.
  const t = 2 * at - 1;
  const blend = t * t * (3 - 2 * t);
  const fair = (base: number, end: number) => base + (end - base) * blend;
  const middle = profileCut(body, 0.5);
  const w = Math.max(original.width, fair(middle.width, body.firewall.width));
  const h = Math.max(original.height, fair(middle.height, body.firewall.height));
  return {
    width: w,
    height: h,
    centre: original.centre * (1 - blend),
    radius: middle.radius === null ? null : Math.min(middle.radius, w / 2, h / 2),
  };
}

function profileCut({ width, height, sections }: BodyLine, at: number): BodyCut {
  if (!sections) {
    const share = Math.sqrt(Math.max(0, 1 - (2 * at - 1) ** 2));
    return {
      width: width * share,
      height: height * share,
      radius: null,
      centre: 0,
    };
  }
  const read = (key: keyof BodySection) =>
    curveAt(
      sections.map((section): [number, number] => [section.at, section[key]]),
      at
    );
  const cut = { width: width * read("width"), height: height * read("height") };
  return {
    ...cut,
    radius: (read("corner") * Math.min(cut.width, cut.height)) / 2,
    centre: height * read("rise"),
  };
}

/** Height of the middle of the body at `x`. */
export const bodyCentreAt = (body: BodyLine, x: number): number =>
  bodyCutAt(body, x - body.noseX).centre;

/** Width of the body at `x`, or zero ahead of or behind it. */
export function bodyWidthAt(body: BodyLine, x: number): number {
  const along = x - body.noseX;
  return along <= 0 || along > body.length || (along === body.length && !body.firewall) ? 0 : bodyCutAt(body, along).width;
}

/** Height of that body's upper surface above the wing root at `x`. */
export function bodyTopAt(body: BodyLine, x: number): number {
  const along = x - body.noseX;
  const { height, centre } = bodyCutAt(body, along);
  return along <= 0 || along > body.length || (along === body.length && !body.firewall) ? centre : centre + height / 2;
}

/**
 * Points around a cross-section from its middle, as right and up in metres.
 * Neighbouring cuts match point for point, so some may coincide.
 */
export function cutRing(
  { width, height, radius }: BodyCut,
  count: number
): [number, number][] {
  if (radius === null)
    return Array.from({ length: count }, (_, at) => {
      const angle = (at / count) * 2 * Math.PI;
      return [(width / 2) * Math.cos(angle), (height / 2) * Math.sin(angle)];
    });
  const each = Math.round(count / 4);
  return [0, 1, 2, 3].flatMap((quarter) => {
    const right = quarter === 0 || quarter === 3 ? 1 : -1;
    const up = quarter < 2 ? 1 : -1;
    return Array.from({ length: each }, (_, step): [number, number] => {
      const angle = ((quarter + step / (each - 1)) * Math.PI) / 2;
      return [
        right * (width / 2 - radius) + radius * Math.cos(angle),
        up * (height / 2 - radius) + radius * Math.sin(angle),
      ];
    });
  });
}

/** Whether a box this far off the wing root line fits inside a cut. */
export function cutHolds(
  { width, height, radius, centre }: BodyCut,
  [y, z]: [number, number],
  [across, tall]: [number, number]
): boolean {
  const out = Math.abs(y) + across / 2;
  const up = Math.abs(z - centre) + tall / 2;
  if (out > width / 2 || up > height / 2) return false;
  if (radius === null)
    return ((2 * out) / width) ** 2 + ((2 * up) / height) ** 2 <= 1;
  const [past, over] = [out - width / 2 + radius, up - height / 2 + radius];
  return past <= 0 || over <= 0 || Math.hypot(past, over) <= radius;
}

/** Lowest and highest inside point of a cut `out` metres off its middle. */
export function cutReach(
  { width, height, radius, centre }: BodyCut,
  out: number
): [number, number] | null {
  if (out > width / 2) return null;
  const past = radius === null ? 0 : out - width / 2 + radius;
  let up = height / 2;
  if (radius === null) up *= Math.sqrt(1 - ((2 * out) / width) ** 2 || 0);
  else if (past > 0) up += Math.sqrt(radius ** 2 - past ** 2) - radius;
  return [centre - up, centre + up];
}

const FIT_CUTS = 200;
const HALVINGS = 30;

/** Where to cut a body to test a fit, in metres from the front. */
const fitCuts = ({ length, sections }: BodyLine) =>
  [
    ...new Set([
      ...Array.from(
        { length: FIT_CUTS + 1 },
        (_, index) => (index / FIT_CUTS) * length
      ),
      ...(sections?.map(({ at }) => at * length) ?? []),
    ]),
  ].sort((a, b) => a - b);

/** Whether a box fits between two distances from the front of a body. */
export const holdsBetween = (
  body: BodyLine,
  [from, to]: [number, number],
  off: [number, number],
  size: [number, number]
): boolean =>
  from >= 0 &&
  to <= body.length &&
  [from, ...fitCuts(body).filter((at) => at > from && at < to), to].every(
    (along) => cutHolds(bodyCutAt(body, along), off, size)
  );

/**
 * The floor and ceiling for a box of this width between two distances from the
 * front of a body, or null where the body is too narrow or too short for it.
 */
export function roomBetween(
  body: BodyLine,
  [from, to]: [number, number],
  y: number,
  across: number
): [number, number] | null {
  if (from < 0 || to > body.length) return null;
  const out = Math.abs(y) + across / 2;
  let [floor, ceiling] = [-Infinity, Infinity];
  const step = body.length / FIT_CUTS;
  const cuts = [from, to];
  for (let at = step * Math.ceil(from / step); at < to; at += step)
    cuts.push(at);
  for (const { at } of body.sections ?? [])
    if (at * body.length > from && at * body.length < to)
      cuts.push(at * body.length);
  for (const along of cuts) {
    const reach = cutReach(bodyCutAt(body, along), out);
    if (!reach) return null;
    floor = Math.max(floor, reach[0]);
    ceiling = Math.min(ceiling, reach[1]);
  }
  return [floor, ceiling];
}

/**
 * Every stretch along a body that takes a box of this width and height so far
 * off the wing root line, in metres from the front.
 */
export function stretchesHolding(
  body: BodyLine,
  off: [number, number],
  size: [number, number]
): [number, number][] {
  const fits = (along: number) => cutHolds(bodyCutAt(body, along), off, size);
  const points = fitCuts(body);
  const runs: [number, number][] = [];
  for (let index = 0; index < points.length; index++) {
    if (!fits(points[index])) continue;
    const run = runs[runs.length - 1];
    if (run?.[1] === index - 1) run[1] = index;
    else runs.push([index, index]);
  }
  const edge = (inside: number, outside: number) => {
    let [good, bad] = [inside, outside];
    for (let step = 0; step < HALVINGS; step++) {
      const middle = (good + bad) / 2;
      if (fits(middle)) good = middle;
      else bad = middle;
    }
    return good;
  };
  return runs.map(([first, last]) => [
    first === 0 ? 0 : edge(points[first], points[first - 1]),
    last === points.length - 1
      ? body.length
      : edge(points[last], points[last + 1]),
  ]);
}

/**
 * The longest stretch along a body that takes a box of this width and height
 * so far off the wing root line, in metres from the front.
 */
export function stretchHolding(
  body: BodyLine,
  off: [number, number],
  size: [number, number]
): [number, number] | null {
  const runs = stretchesHolding(body, off, size);
  if (!runs.length) return null;
  return runs.reduce((best, run) =>
    run[1] - run[0] > best[1] - best[0] ? run : best
  );
}

/** The cut with the largest area. */
export function largestCut(body: BodyLine): BodyCut {
  const cuts = bodyCuts(body, FIT_CUTS).map((along) => bodyCutAt(body, along));
  return cuts.reduce((best, cut) =>
    cut.width * cut.height > best.width * best.height ? cut : best
  );
}

/** Distances from the front at which to cut the body, closer where it curves. */
export function bodyCuts({ length, sections }: BodyLine, steps: number) {
  if (!sections)
    return Array.from(
      { length: steps + 1 },
      (_, step) => (length / 2) * (1 - Math.cos((step / steps) * Math.PI))
    );
  return sections.slice(1).reduce<number[]>(
    (cuts, { at }, index) => {
      const from = sections[index].at;
      const parts = Math.max(2, Math.ceil(steps * (at - from)));
      return [
        ...cuts,
        ...Array.from(
          { length: parts },
          (_, part) => length * (from + ((part + 1) / parts) * (at - from))
        ),
      ];
    },
    [0]
  );
}

/** Rise of the middle that makes a tail count as raised, over body height. */
const RAISED = 0.05;

/** Where the body starts to rise towards its tail, or null when it does not. */
export function raisedTailX(body: BodyLine): number | null {
  const cuts = bodyCuts(body, FIT_CUTS);
  const raised = cuts.map(
    (along) => bodyCutAt(body, along).centre > RAISED * body.height
  );
  const last = raised.lastIndexOf(false);
  return last === cuts.length - 1 ? null : body.noseX + cuts[last + 1];
}

/** Seen from above, the edge of the body as distances aft and right. */
export function bodyLoop(body: BodyLine, steps = 48): [number, number][] {
  const right = bodyCuts(body, steps).map((along): [number, number] => [
    body.noseX + along,
    bodyCutAt(body, along).width / 2,
  ]);
  const left = right.map(([x, y]): [number, number] => [x, -y]).reverse();
  return [...right, ...left];
}

/** Perimeter and area of a rounded rectangle. */
const cutSize = ({ width, height, radius }: BodyCut) => ({
  perimeter: 2 * (width + height) - (8 - 2 * Math.PI) * radius!,
  area: width * height - (4 - Math.PI) * radius! ** 2,
});

const MEASURED_CUTS = 120;

/** Adds up `part` over the lengths between neighbouring cuts. */
function overCuts(
  body: BodyLine,
  part: (cut: ReturnType<typeof cutSize>) => number
) {
  const cuts = bodyCuts(body, MEASURED_CUTS);
  const values = cuts.map((along) => part(cutSize(bodyCutAt(body, along))));
  return cuts
    .slice(1)
    .reduce(
      (sum, along, index) =>
        sum + ((values[index] + values[index + 1]) / 2) * (along - cuts[index]),
      0
    );
}

/**
 * Wetted area. One ellipsoid follows Raymer, 6th ed., Eq. 7.13: 3.4 times the
 * mean of its top and side outlines. A body in sections follows Gundlach,
 * Designing Unmanned Aircraft Systems, Eq. 4.48: the mean perimeter of each
 * pair of cuts times the distance between them, with the flat ends added.
 */
export function bodyWettedArea(body: BodyLine): number {
  const { length, width, height, sections } = body;
  if (!sections && !body.firewall) return (3.4 * (Math.PI / 4) * length * (width + height)) / 2;
  const ends = [0, length].map((along) => cutSize(bodyCutAt(body, along)).area);
  return overCuts(body, ({ perimeter }) => perimeter) + ends[0] + ends[1];
}

/** Space inside the outer surface, in cubic metres. */
export const bodyVolume = (body: BodyLine): number =>
  body.sections || body.firewall
    ? overCuts(body, ({ area }) => area)
    : (Math.PI / 6) * body.length * body.width * body.height;
