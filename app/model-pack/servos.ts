import * as T from "three";
import { drill, roundedRect, Solid } from "./solids";

export interface Servo {
  id: string;
  name: string;
  maker: string;
  /** Length, width and height of the case, standing upright. */
  caseMm: [number, number, number];
  massG: number;
  tabs: {
    overallMm: number;
    /** Underside of the tabs above the bottom of the case. */
    undersideMm: number;
    /** Each screw hole from the output shaft: the far end, then the near one. */
    holeToShaftMm: [number, number];
    holeDiameterMm: number;
    thicknessMm: number;
  } | null;
  output: {
    fromCaseEndMm: number | null;
    spline: string | null;
    shaftDiameterMm: number | null;
  };
  /** Top of the horn above the bottom of the case, and its disc. */
  horn: { topMm: number; diameterMm: number; thicknessMm: number } | null;
  sources: string[];
  notes: string[];
}

/**
 * A servo on its side as the app fits one: case length along X, output shaft
 * towards negative Y. The case is centred; tabs and horn reach past its box.
 */
export function servo(row: Servo, pattern: Servo): Solid {
  const root = new Solid(row.id);
  const [length, width, height] = row.caseMm;
  const tabs = row.tabs ?? pattern.tabs!;
  const horn = row.horn ?? pattern.horn!;
  const fromEnd = row.output.fromCaseEndMm ?? pattern.output.fromCaseEndMm!;
  const shaft = (row.output.shaftDiameterMm ?? pattern.output.shaftDiameterMm!) / 2;
  /** Height above the bottom of the case, as a position along Y. */
  const up = (mm: number) => height / 2 - mm;
  const axis = -length / 2 + fromEnd;

  /** An outline seen from above the horn, between two heights. */
  const layer = (
    into: Solid,
    finish: "plastic" | "black" | "label",
    outline: T.Shape,
    [from, to]: [number, number],
    aft = 0
  ) =>
    into.add(
      finish,
      new T.ExtrudeGeometry(outline, {
        depth: to - from, bevelEnabled: false, curveSegments: 8,
      })
        .translate(aft, 0, from)
        .rotateX(Math.PI / 2)
        .translate(0, height / 2, 0)
    );

  const seams = [0, 6, tabs.undersideMm - 1, height];
  seams.slice(1).forEach((to, i) =>
    layer(root, "plastic", roundedRect(length - (i === 1 ? 0.6 : 0), width - (i === 1 ? 0.6 : 0), 1.2), [seams[i], to])
  );
  const [far, near] = tabs.holeToShaftMm;
  const plate = roundedRect(tabs.overallMm, width, 1.5);
  const centre = axis + (far - near) / 2;
  for (const x of [axis - near, axis + far])
    drill(plate, x - centre, 0, tabs.holeDiameterMm / 2);
  layer(root, "plastic", plate, [tabs.undersideMm, tabs.undersideMm + tabs.thicknessMm], centre);
  root.box("label", [-length * 0.3, up(tabs.undersideMm - 3), width / 2 - 0.35], [length * 0.4, up(6), width / 2 - 0.05]);

  const top = horn.topMm;
  root.post("black", "y", [axis, up(height), 0], -(top - horn.thicknessMm - height) * 0.45, shaft * 1.35);
  const arm = root.moving("horn", [axis, up(top), 0]);
  const stem = top - height;
  arm.post("steel", "y", [0, stem * 0.75, 0], -stem * 0.4, shaft);
  const disc = new T.Shape().absarc(0, 0, horn.diameterMm / 2, 0, 2 * Math.PI, false);
  for (let i = 0; i < 6; i++) {
    const turn = (i / 6) * 2 * Math.PI;
    drill(disc, Math.cos(turn) * horn.diameterMm * 0.34, Math.sin(turn) * horn.diameterMm * 0.34, 0.75);
  }
  arm.add(
    "white",
    new T.ExtrudeGeometry(disc, { depth: horn.thicknessMm, bevelEnabled: false, curveSegments: 12 })
      .rotateX(Math.PI / 2)
      .translate(0, horn.thicknessMm, 0)
  );
  arm.post("white", "y", [0, horn.thicknessMm, 0], stem * 0.35, shaft * 1.3);
  arm.post("steel", "y", [0, 0.4, 0], -0.35, shaft * 0.7);
  return root;
}

export const servoNotes = (row: Servo, pattern: Servo) => [
  ...row.notes,
  ...(row.tabs
    ? []
    : [`Tabs, output shaft and horn follow the ${pattern.name}. This maker page gives the case only.`]),
];
