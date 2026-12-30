import { atom, type Getter } from "jotai";
import { z } from "zod";
import * as a from "../atoms";
import { M_PER_FT } from "../constants";
import { estimatedFuselageLengthM } from "../fuselageLength";
import {
  isLayoutInputKey,
  layoutInputsAtom,
  type LayoutInputKey,
  parseLayoutInputText,
  ribCount,
  resolvedPlanformAtom,
} from "../layoutInputs";
import { rootChord } from "../planform";
import {
  bodyEstimates,
  cabinEstimates,
  engineSize,
  enginePosition,
  leadingEdge,
  gearEstimates,
  legEstimates,
  outgrown,
  placeRows,
  propEstimates,
  riggingEstimates,
  rowEstimates,
  seatEstimates,
  seatFaults,
  tailPosition,
  tailShape,
  tankEstimates,
  tyreEstimates,
  wingEngineOffset,
  wingStation,
  type Estimate,
  type Estimates,
} from "./estimates";
import {
  isJetCategory,
  isUnpoweredCategory,
} from "../../data/aircraftTypes";
import { checks, rad, type SceneData, type Point } from "./model";
import { fuselageProfileFor, uprightSeating } from "./fuselage";
import type { Finish, Section, StandIn } from "./types";

const inch = M_PER_FT / 12;
const signed = z.number(),
  positive = signed.positive(),
  count = signed.int().nonnegative();
const angle = signed.gt(-90).lt(90);
export const decimal = z
  .string()
  .trim()
  .min(1)
  .regex(/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i)
  .transform(Number);
const lengthHint =
  "Distance aft of the nose. A negative value is ahead of the nose.";
const heightHint =
  "Height above the fuselage centreline. Use a negative value below it.";
const plan = "wing-and-airfoil";
export type LayoutChoices = {
  finish?: Finish;
  entries?: Record<string, string | undefined>;
};
type Write = (changes: Record<string, string | undefined>) => void;
type NumericKey = {
  [K in keyof typeof a]: (typeof a)[K] extends a.ProvisionalAtom
    ? K extends `${infer Name}Atom`
      ? Name
      : never
    : never;
}[keyof typeof a];
export type OwnedKey = NumericKey | "wingDihedralDeg" | "wingTwistDeg";

/** Sizes Component weights and Drag share with this sheet. */
export interface SharedSizes {
  drafts: Partial<Record<LayoutInputKey, string>>;
  /** Undefined goes back to the estimate. */
  set: (key: LayoutInputKey, raw: string | undefined, changed: boolean) => void;
  confirm: (key: OwnedKey, value: number) => void;
}

/** The wing and weight as their sheets show them, confirmed or not. */
const livePlanformAtom = atom((get) => ({
  span: get(a.wingspanMAtom),
  mean: get(a.meanChordMAtom),
  area: get(a.wingAreaM2Atom),
}));

/**
 * What the layout needs from the design. The drawing waits for a confirmed
 * weight and wing. A sheet that only wants the estimates takes them as shown.
 */
function readDesign(get: Getter, live = false) {
  const statuses = get(a.quantityStatusesAtom);
  const read = (key: NumericKey, rule = positive) => {
    const source = a[(key + "Atom") as keyof typeof a] as a.ProvisionalAtom;
    if (statuses[key] !== "confirmed") return null;
    return rule.safeParse(get(source)).data ?? null;
  };
  const shown = (key: NumericKey): Estimate => ({
    value: get(a[(key + "Atom") as keyof typeof a] as a.ProvisionalAtom),
    basis: "The value on its own sheet, not confirmed yet.",
  });
  const mtow = live ? get(a.mtowLbAtom) : read("mtowLb");
  const length = get(a.fuselageLengthOverrideMAtom);
  const wing = get(live ? livePlanformAtom : resolvedPlanformAtom);
  return {
    length:
      length === null && mtow
        ? estimatedFuselageLengthM(get(a.aircraftTypeAtom), mtow)
        : length,
    estimate: length === null,
    type: get(a.aircraftTypeAtom),
    mtow,
    area: wing?.area,
    tailArm: read("tailArmFt"),
    tailSweep: read("horizontalTailSweepDeg", angle),
    finSweep: read("verticalTailSweepDeg", angle),
    finRatio: read("verticalTailThicknessRatio"),
    spare: get(layoutInputsAtom),
    span: wing?.span,
    mean: wing?.mean,
    taper: read("taperRatio"),
    tc: read("thicknessToChord"),
    sweep: read("sweepQuarterChordDeg", angle),
    dihedral: get(a.wingDihedralDegAtom),
    twist: get(a.wingTwistDegAtom),
    incidence: read("wingIncidenceDeg", angle),
    section: get(a.wingSectionNameAtom),
    horizontal: [
      read("horizontalTailAreaM2"),
      read("horizontalTailAspectRatio"),
      read("horizontalTailTaper"),
    ],
    vertical: [
      read("verticalTailAreaM2"),
      read("verticalTailAspectRatio"),
      read("verticalTailTaper"),
    ],
    pilots: read("pilotCount", count),
    passengers: read("passengerCount", count),
    fuel:
      mtow && read("fuelFraction", positive.lt(1))
        ? get(a.fuelGallonsAtom)
        : null,
    engine: mtow ? get(a.selectedEngineAtom) : null,
    engineConfirmed: get(a.committedStagesAtom).sref,
    diameterM: get(a.fuselageDiameterMAtom),
    shown: {
      taper: shown("taperRatio"),
      tc: shown("thicknessToChord"),
      sweep: shown("sweepQuarterChordDeg"),
      incidence: shown("wingIncidenceDeg"),
    },
    engines: live ? get(a.engineCountAtom) : read("engineCount", count),
    diameter: read("propellerDiameterFt"),
    hub: read("hubDiameterRatio", positive.lt(1)),
    aircraftType: get(a.aircraftTypeAtom),
    jet: isJetCategory(get(a.aircraftTypeAtom)),
    unpowered: isUnpoweredCategory(get(a.aircraftTypeAtom)),
    glider: get(a.aircraftTypeAtom).startsWith("SailPlane"),
    uncrewed: get(a.aircraftTypeAtom).startsWith("UAV"),
  };
}
export const layoutDesignAtom = atom((get) => readDesign(get));
const liveDesignAtom = atom((get) => readDesign(get, true));
/** Panel order. Parts are worked out in the order their estimates need. */
const ORDER = [
  "body",
  "wing",
  "tail",
  "fin",
  "people",
  "cabin",
  "engines",
  "prop",
  "tanks",
  "gear",
];
const rounded = ({ value }: Estimate) => String(Number(value.toFixed(3)));
const inFeet = (metres?: Estimate) =>
  metres && { ...metres, value: metres.value / M_PER_FT };
const metres = (n: number) => n.toFixed(3) + " m";

export function assemble(
  d: ReturnType<typeof readDesign>,
  choices: LayoutChoices,
  write: Write,
  sizes: SharedSizes
) {
  const finish =
    choices.finish === "carbon" || choices.finish === "aluminium"
      ? choices.finish
      : null;
  const scene: SceneData = { finish },
    sections: Section[] = [],
    problems: string[] = [];
  const part = (id: string, label: string) => {
    const s: Section = {
      id,
      label,
      ready: false,
      missing: [],
      facts: [],
      notes: [],
      fields: [],
      actions: [],
    };
    sections.push(s);
    const standIns: StandIn[] = (s.standIns = []);
    const guess: Estimates = {};
    function need(
      raw: unknown,
      label: string,
      path: string,
      rule = positive,
      standIn?: Estimate,
      unit = "",
      owned?: OwnedKey
    ) {
      const result = rule.safeParse(raw);
      if (result.success) return result.data;
      s.missing.push({
        label: standIn
          ? label + " (estimate " + (rounded(standIn) + " " + unit).trim() + ")"
          : label,
        path,
        estimated: standIn !== undefined,
        confirm:
          standIn && owned
            ? () => sizes.confirm(owned, Number(rounded(standIn)))
            : undefined,
      });
      if (standIn) standIns.push({ label, unit, ...standIn });
      return standIn?.value ?? NaN;
    }
    /** A size other sheets read too, edited here in its own unit. */
    function shared(
      key: LayoutInputKey,
      label: string,
      hint: string,
      unit: string,
      standIn?: Estimate
    ) {
      const stored = d.spare[key];
      const draft = sizes.drafts[key];
      const value =
        draft ??
        (stored !== undefined ? String(stored) : standIn && rounded(standIn)) ??
        "";
      const parsed = parseLayoutInputText(key, value);
      s.fields.push({
        id: key,
        label,
        hint: hint + (standIn ? " Estimate: " + standIn.basis : ""),
        basis: standIn?.basis,
        cite: standIn?.cite,
        unit,
        value,
        estimate:
          draft === undefined && stored === undefined && standIn !== undefined,
        error: !parsed.ok && value.trim() ? parsed.error : undefined,
        set: (raw) => sizes.set(key, raw, raw !== value),
        restore: standIn && (() => sizes.set(key, undefined, true)),
      });
      return parsed.ok ? parsed.value : NaN;
    }
    function read(key: string, rule = positive) {
      const raw = choices.entries?.[id + "." + key];
      const standIn = guess[key];
      const estimate = typeof raw !== "string" && standIn !== undefined;
      const value = estimate ? rounded(standIn) : (raw ?? "");
      return { value, estimate, result: decimal.pipe(rule).safeParse(value) };
    }
    /** The value a field holds, before it is listed. */
    const value = (key: string, rule = positive) =>
      read(key, rule).result.data ?? NaN;
    function field(
      key: string,
      label: string,
      hint: string,
      rule = positive,
      unit = "m",
      optional = false
    ) {
      const name = id + "." + key;
      const standIn = guess[key];
      const { value, estimate, result } = read(key, rule);
      s.fields.push({
        id: key,
        label,
        hint:
          (optional ? "Optional. " : "") +
          hint +
          (standIn ? " Estimate: " + standIn.basis : ""),
        cite: standIn?.cite,
        unit,
        value,
        estimate,
        error:
          !result.success && value.trim()
            ? result.error.issues[0].message
            : undefined,
        set: (raw) => write({ [name]: raw }),
        restore: standIn && (() => write({ [name]: undefined })),
      });
      return result.success ? result.data : NaN;
    }
    const fact = (label: string, value: string, hint?: string) =>
      s.facts.push({ label, value, hint });
    const resolved = (...numbers: number[]) => numbers.every(Number.isFinite);
    return {
      s,
      standIns,
      guess,
      need,
      read,
      value,
      field,
      shared,
      fact,
      resolved,
    };
  };
  {
    const { s, standIns, need, shared, fact, resolved } = part(
      "body",
      "Fuselage"
    );
    const length = need(d.length, "takeoff weight for length", "mtow");
    const lengthRule =
      "Raymer, Aircraft Design, 6th ed., Table 6.3. Length in feet is a × takeoff weight in lb raised to C for this aircraft class.";
    if (d.estimate && d.length)
      standIns.push({
        label: "Overall length",
        value: d.length,
        unit: "m",
        basis: lengthRule,
      });
    const typical = d.length
      ? bodyEstimates(d.diameterM, !d.glider && !d.uncrewed)
      : {};
    const width =
        shared(
          "wFuselageFt",
          "Width",
          "Outside width at the widest station.",
          "ft",
          inFeet(typical.width)
        ) * M_PER_FT,
      depth =
        shared(
          "dFsFt",
          "Depth",
          "Outside depth at the deepest station.",
          "ft",
          inFeet(typical.depth)
        ) * M_PER_FT;
    if (resolved(length, width, depth)) {
      const profile = fuselageProfileFor(d.aircraftType);
      scene.body =
        profile === "ga"
          ? { length, width, depth }
          : { length, width, depth, profile };
      s.ready = true;
      fact(
        d.estimate ? "Estimated length" : "Length",
        metres(length),
        d.estimate
          ? lengthRule
          : "Overall length along the fuselage."
      );
    }
    s.notes.push(
      "The nose is the origin. Stations increase aft. Heights are relative to the centreline. Windows and loft contours are illustrative."
    );
  }
  {
    const { s, guess, need, field, shared, fact, resolved } = part(
      "wing",
      "Wing and ribs"
    );
    guess.y = {
      value: 0,
      basis: "On the fuselage centreline. Use a negative value for a low wing.",
    };
    const span = need(d.span, "wing area and aspect ratio", "sref");
    const { taper: usual, tc, sweep: swept, incidence: rigged } = d.shown;
    const taper = need(
        d.taper,
        "taper",
        plan,
        positive,
        usual,
        "",
        "taperRatio"
      ),
      ratio = need(
        d.tc,
        "thickness ratio",
        plan,
        positive,
        tc,
        "",
        "thicknessToChord"
      ),
      sweep = need(
        d.sweep,
        "quarter chord sweep",
        plan,
        angle,
        swept,
        "°",
        "sweepQuarterChordDeg"
      );
    const rigging = riggingEstimates(sweep);
    const dihedral = need(
        d.dihedral,
        "dihedral",
        plan,
        angle,
        rigging.dihedral,
        "°",
        "wingDihedralDeg"
      ),
      twist = need(
        d.twist,
        "twist",
        plan,
        angle,
        rigging.twist,
        "°",
        "wingTwistDeg"
      ),
      incidence = need(
        d.incidence,
        "incidence",
        plan,
        angle,
        rigged,
        "°",
        "wingIncidenceDeg"
      );
    const root = d.mean ? rootChord(d.mean, taper) : NaN;
    const x = shared(
      "leDistanceM",
      "Root leading edge",
      lengthHint,
      "m",
      d.mean && d.area && d.span
        ? wingStation(
            scene.body?.length,
            { root, reach: span / 2, taper, sweep },
            tailShape({
              vertical: false,
              type: d.type,
              engines: d.engines,
              plan: { area: d.area, mean: d.mean, span: d.span },
              length: scene.body?.length ?? null,
              arm: d.tailArm && d.tailArm * M_PER_FT,
              sweep: null,
              ratio: null,
            })
          )
        : undefined
    );
    const y = field("y", "Root height", heightHint, signed);
    if (
      d.mean &&
      resolved(span, taper, ratio, sweep, dihedral, twist, incidence, x, y)
    ) {
      const ribs = ribCount(span, d.mean);
      if (ribs > 500)
        s.notes.push("The viewer supports up to 500 ribs per side.");
      else {
        scene.wing = {
          x,
          y,
          reach: span / 2,
          root,
          taper,
          ratio,
          sweep,
          dihedral,
          twist,
          incidence,
          ribs,
          section: d.section ?? undefined,
        };
        s.ready = true;
        fact("Span", metres(span), "Square root of wing area × aspect ratio.");
        fact(
          "Ribs per side",
          String(ribs),
          "Structure uses the integer part of span divided by mean chord, plus one. Rib stations are evenly spaced for display."
        );
        fact("Profile", d.section ?? "Symmetric NACA envelope");
      }
    }
    s.notes.push("Cutaway shows the ribs. Spar lines are schematic.");
  }
  for (const vertical of [false, true]) {
    const { s, guess, need, value, field, resolved, fact } = part(
      vertical ? "fin" : "tail",
      vertical ? "Fin" : "Tailplane"
    );
    const shape = tailShape({
      vertical,
      type: d.type,
      engines: d.engines,
      plan:
        d.area && d.mean && d.span
          ? { area: d.area, mean: d.mean, span: d.span }
          : null,
      length: scene.body?.length ?? null,
      arm: d.tailArm && d.tailArm * M_PER_FT,
      wing: scene.wing,
      sweep: vertical ? d.finSweep : d.tailSweep,
      ratio: vertical ? d.finRatio : null,
    });
    const path = vertical ? "control/rudder" : "control/elevator";
    const [area, ar, taper] = (vertical ? d.vertical : d.horizontal).map(
      (n, i) =>
        need(
          n,
          ["area", "aspect ratio", "taper"][i],
          path,
          positive,
          [shape.area, shape.aspect, shape.taper][i],
          i ? "" : "m²",
          (vertical
            ? ([
                "verticalTailAreaM2",
                "verticalTailAspectRatio",
                "verticalTailTaper",
              ] as const)
            : ([
                "horizontalTailAreaM2",
                "horizontalTailAspectRatio",
                "horizontalTailTaper",
              ] as const))[i]
        )
    );
    const reach = Math.sqrt(area * ar) / (vertical ? 1 : 2);
    const root = (2 * area) / (Math.sqrt(area * ar) * (1 + taper));
    Object.assign(guess, { sweep: shape.sweep, tc: shape.ratio });
    Object.assign(
      guess,
      resolved(reach, root, value("sweep", angle)) &&
        tailPosition(
          { root, reach, taper, vertical, sweep: value("sweep", angle) },
          shape.arm,
          scene.wing,
          scene.body
        )
    );
    const x = field("x", "Root leading edge", lengthHint, signed),
      y = field("y", "Root height", heightHint, signed);
    const sweep = field(
      "sweep",
      "Sweep",
      "Angle of the quarter chord line. Positive is swept back.",
      angle,
      "°"
    );
    const ratio = field(
      "tc",
      "Thickness ratio",
      "Maximum thickness divided by local chord.",
      positive,
      ""
    );
    if (resolved(area, ar, taper, x, y, sweep, ratio)) {
      scene[vertical ? "fin" : "tail"] = {
        x,
        y,
        reach,
        root,
        taper,
        ratio,
        sweep,
        vertical,
        incidence: 0,
        dihedral: 0,
        twist: 0,
      };
      s.ready = true;
      fact(
        vertical ? "Height" : "Span",
        metres(vertical ? reach : 2 * reach),
        "Square root of area × aspect ratio."
      );
    }
    s.notes.push(
      "The preview uses symmetric sections with no twist or incidence."
    );
  }
  let isTurbofan = false;
  {
    const { s, standIns, guess, need, read, value, field, fact, resolved } =
      part("engines", "Engine installation");
    const number = d.unpowered
      ? 0
      : need(d.engines, "engine count", "sref", count);
    if (d.unpowered || number === 0) {
      s.ready = true;
      fact("Configuration", "Unpowered");
      s.notes.push("Unpowered aircraft require no engine installation.");
    } else if (!d.engine) {
      s.missing.push({ path: "sref", label: "engine selection" });
    } else if (number >= 1 && number <= 4) {
      const model = d.engine.name;
      if (!d.engineConfirmed) {
        s.missing.push({
          path: "sref",
          label: "engine selection",
          estimated: true,
        });
        standIns.push({
          label: "engine selection",
          value: model,
          unit: "",
          basis: "The engine on its own sheet, not confirmed yet.",
        });
      }
      isTurbofan =
        d.engine.engineType === "turbofan" ||
        (d.jet && d.engine.ratedHp === 0);
      const engineKind = isTurbofan
        ? ("turbofan" as const)
        : d.engine.engineType === "turboprop"
          ? ("turboprop" as const)
          : ("piston" as const);
      fact("Model", model);
      const knownPiston = model === "O-320-D2J";
      const turbofanThrust =
        isTurbofan && d.engine.thrustLbf && d.engine.thrustLbf > 0
          ? d.engine.thrustLbf
          : null;
      if (!knownPiston && turbofanThrust === null) {
        const typical = engineSize(d.engine.ratedHp);
        guess[model + "Length"] = typical.Length;
        guess[model + "Height"] = typical.Height;
        guess[model + "Width"] = typical.Width;
      }
      const turbofanDims =
        turbofanThrust !== null
          ? (() => {
              // Raymer 6th ed., Ch. 10, Eqs. (10.5)–(10.6), p. 284 (non-afterburning turbofan).
              const bpr = turbofanThrust >= 10000 ? 5.1 : 3.5;
              const mach = 0.8;
              const lengthM =
                0.185 * turbofanThrust ** 0.4 * mach ** 0.2 * M_PER_FT;
              const diameterM =
                0.033 * turbofanThrust ** 0.5 * Math.exp(0.04 * bpr) * M_PER_FT;
              return { lengthM, diameterM };
            })()
          : null;
      const diameter =
        turbofanDims !== null
          ? turbofanDims.diameterM
          : (d.diameter ?? propEstimates(d.engine, null).diameterFt?.value ?? NaN) *
            M_PER_FT;
      guess.z = wingEngineOffset(scene.body, diameter);
      if (number === 4 && guess.z) {
        guess.z2 = {
          value: guess.z.value * 1.8,
          basis: "Outboard pair estimate at 1.8× the inboard offset.",
        };
      }
      const position = (engines: number) =>
        enginePosition(
          engines,
          knownPiston
            ? 29.05 * inch
            : turbofanDims
              ? turbofanDims.lengthM
              : value(model + "Length"),
          diameter,
          value("z"),
          scene
        );
      Object.assign(guess, position(number >= 2 ? 2 : 1));
      const x = field(
          "x",
          isTurbofan ? "Inlet plane" : "Propeller plane",
          lengthHint,
          signed
        ),
        y = field(
          "y",
          isTurbofan ? "Nacelle height" : "Shaft height",
          heightHint,
          signed
        );
      const z =
        number >= 2
          ? field(
              "z",
              isTurbofan ? "Inboard offset" : "Shaft offset",
              "Distance from the centreline to the inboard engine pair."
            )
          : 0;
      if (number >= 2) {
        const nose = position(1);
        for (const { id, label } of s.fields) {
          if (id !== "x" && id !== "y") continue;
          const saved = read(id, signed);
          const wing = guess[id];
          if (saved.estimate || !nose[id] || !wing) continue;
          if (saved.result.data === Number(rounded(nose[id])))
            problems.push(
              `${label} is saved at the nose, ${saved.value} m. The wing estimate is ${rounded(wing)} m. Clear the entry to use it.`
            );
        }
      }
      const zOut =
        number === 4
          ? field(
              "z2",
              "Outboard offset",
              "Distance from the centreline to the outboard engine pair."
            )
          : 0;
      let size: Point;
      if (knownPiston) {
        size = [29.05 * inch, 23 * inch, 32.24 * inch];
        fact(
          "L × H × W",
          "29.05 × 23 × 32.24 in",
          "Lycoming O-320 Series Operator’s Manual, Table 1, p. 1-3, D2J."
        );
      } else if (turbofanDims !== null) {
        size = [
          turbofanDims.lengthM,
          turbofanDims.diameterM,
          turbofanDims.diameterM,
        ];
        const nacelleRule =
          "Raymer, 6th ed., Ch. 10, Eqs. (10.5)–(10.6), p. 284.";
        standIns.push(
          {
            label: "Nacelle length",
            value: turbofanDims.lengthM,
            unit: "m",
            basis: nacelleRule,
          },
          {
            label: "Nacelle diameter",
            value: turbofanDims.diameterM,
            unit: "m",
            basis: nacelleRule,
          }
        );
        fact(
          "Nacelle L × D",
          `${turbofanDims.lengthM.toFixed(2)} × ${turbofanDims.diameterM.toFixed(2)} m`,
          nacelleRule
        );
      } else {
        size = ["Length", "Height", "Width"].map((key) =>
          field(
            model + key,
            key,
            "Overall engine dimension including accessories for the selected model."
          )
        ) as Point;
      }
      if (model === "O-200-A")
        s.notes.push(
          "EASA IM.E.101 issue 3, p. 6 gives inconsistent length units for the O-200-A. Use your installation drawing."
        );
      if (resolved(...size, x, y, z, zOut)) {
        const offsets =
          number === 1
            ? [0]
            : number === 2
              ? [-z, z]
              : number === 3
                ? [-z, 0, z]
                : [-zOut, -z, z, zOut];
        const { wing } = scene;
        const dihedral = wing ? Math.tan(rad(wing.dihedral)) : 0;
        if (
          number >= 2 &&
          guess.x &&
          !read("x", signed).estimate &&
          x < guess.x.value - 0.001
        )
          s.stale = {
            values: [
              {
                label: isTurbofan ? "Inlet plane" : "Propeller plane",
                saved: metres(x),
                estimate: metres(guess.x.value),
              },
            ],
            restore: () => write({ "engines.x": undefined }),
          };
        scene.engines = offsets.map((oz) => {
          const extraR =
            number === 4 && Math.abs(oz) === zOut ? Math.max(0, zOut - z) : 0;
          const aft =
            wing && extraR ? leadingEdge(wing, zOut) - leadingEdge(wing, z) : 0;
          return {
            at: [x + aft, y + extraR * dihedral, oz],
            size,
            kind: engineKind,
            cylinders: knownPiston || model === "O-200-A" ? 4 : undefined,
          };
        });
        s.ready = true;
      }
      s.notes.push(
        isTurbofan
          ? "Nacelles start at the inlet plane. Pylons and cowlings are illustrative."
          : "The envelope starts at the propeller plane. Mounts and accessory shapes are illustrative."
      );
    } else if (number > 4)
      s.notes.push("Up to four engines are supported in the 3D layout.");
  }
  {
    const { s, guess, need, field, fact, resolved } = part(
      "prop",
      "Propellers"
    );
    if (d.unpowered || isTurbofan || d.engines === 0) {
      s.ready = true;
      s.notes.push(
        isTurbofan
          ? "Turbofan engines do not use propellers."
          : "Unpowered aircraft do not use propellers."
      );
    } else {
      const typical = propEstimates(d.engine, d.diameter);
      guess.blades = typical.blades;
      const diameter =
        need(
          d.diameter,
          "propeller diameter",
          "performance/take-off",
          positive,
          typical.diameterFt,
          "ft",
          "propellerDiameterFt"
        ) * M_PER_FT;
      const hub = need(
        d.hub,
        "hub diameter ratio",
        "performance/take-off",
        positive.lt(1),
        typical.hub,
        "",
        "hubDiameterRatio"
      );
      const blades = field(
        "blades",
        "Blade count",
        "Whole number of blades per propeller. The viewer supports up to 32.",
        count.positive().max(32),
        ""
      );
      if (!scene.engines)
        s.missing.push({
          path: "aircraft-layout",
          label: "engine installation",
        });
      if (d.engine?.name === "O-320-D2J")
        s.notes.push(
          "Cessna 172P landplane, Pilot’s Operating Handbook (1981), §1. McCauley two-blade, 74–75 in diameter."
        );
      if (d.engine?.name === "O-200-A")
        s.notes.push(
          "Cessna 150M, Pilot’s Operating Handbook (1976), §1. Two blades, 67.5–69 in diameter."
        );
      if (scene.engines && resolved(diameter, hub, blades)) {
        scene.prop = { diameter, hub: hub * diameter, blades };
        s.ready = true;
        fact("Diameter", metres(diameter));
        s.notes.push("Blade sections and pitch are illustrative.");
      }
    }
  }
  {
    const { s, guess, field, resolved } = part("cabin", "Cabin clearances");
    Object.assign(guess, cabinEstimates(scene.body));
    const width = field(
      "width",
      "Clear width",
      "Internal width between side linings at the seats."
    );
    const height = field(
      "height",
      "Clear height",
      "Internal height from floor to headlining."
    );
    const floor = field("floor", "Floor height", heightHint, signed);
    if (resolved(width, height, floor)) {
      scene.cabin = { width, height, floor };
      s.ready = true;
    }
    s.notes.push(
      "Gudmundsson, General Aviation Aircraft Design (2013), ch. 12, p. 533, Fig. 12-15 recommends 20 in per person and 44 in of height for upright seating. The height guidance excludes sailplanes."
    );
  }
  {
    const { s, guess, field, need, read, value, fact, resolved } = part(
      "people",
      "Seats and occupants"
    );
    const n = need(d.pilots, "pilot count", "mtow", count),
      p = need(d.passengers, "passenger count", "mtow", count);
    const total = n + p;
    if (total > 0 && total <= 32) {
      fact("Occupants", n + " crew, " + p + " passengers");
      Object.assign(guess, seatEstimates(total, scene.cabin));
      const abreast = value("across", count.positive().max(total));
      const seats = (
        x: number,
        y: number,
        across: number,
        pitch: number,
        spacing: number
      ) =>
        Array.from({ length: total }, (_, i) => {
          const row = Math.floor(i / across),
            cols = Math.min(across, total - row * across);
          const at: Point = [
            x + row * pitch,
            y,
            ((i % across) - (cols - 1) / 2) * spacing,
          ];
          const name = i < n ? "Pilot " + (i + 1) : "Passenger " + (i - n + 1);
          return { at, height: value("height"), pilot: i < n, name, row };
        });
      const spread = abreast > 1 ? value("spacing") : 0;
      const typed = (key: string) => {
        const { value, result } = read(key, signed);
        return value ? (result.data ?? NaN) : undefined;
      };
      const place = (row: { x?: number; y?: number }) =>
        abreast
          ? placeRows(
              scene,
              value("height"),
              ((abreast - 1) / 2) * spread,
              row,
              (x, y) =>
                seats(
                  x,
                  y,
                  abreast,
                  total > abreast ? value("pitch") : 0,
                  spread
                )
            )
          : undefined;
      const saved = { x: typed("x"), y: typed("y") };
      const held = (["x", "y"] as const).filter(
        (key) => saved[key] !== undefined
      );
      const free = place({});
      const current = held.length ? place(saved) : free;
      Object.assign(guess, rowEstimates(current));
      for (const key of held) guess[key] = rowEstimates(free)[key];
      if (
        scene.body &&
        free &&
        current &&
        outgrown(current, free, scene.body.length)
      )
        s.stale = {
          values: held.map((key) => ({
            label: key === "x" ? "First row" : "Seat height",
            saved: metres(current[key]),
            estimate: metres(free[key]),
          })),
          restore: () =>
            write({ "people.x": undefined, "people.y": undefined }),
        };
      const x = field("x", "First row", lengthHint, signed),
        y = field("y", "Seat height", heightHint, signed);
      const h = field(
        "height",
        "Seated height",
        "Seat cushion to crown. The pose and limb proportions illustrate the available space."
      );
      const across = field(
        "across",
        "Seats per row",
        "Number of seats across the cabin.",
        count.positive().max(total),
        ""
      );
      const pitch =
        total > across
          ? field(
              "pitch",
              "Row pitch",
              "Distance between successive seat reference points."
            )
          : 0;
      const spacing =
        across > 1
          ? field(
              "spacing",
              "Seat spacing",
              "Lateral distance between adjacent seat centres."
            )
          : 0;
      if (resolved(x, y, h, across, pitch, spacing)) {
        const people = seats(x, y, across, pitch, spacing).map((person, i) => {
          const offset = (axis: string) =>
            field(
              i + axis,
              person.name + " " + axis,
              "Offset from the row position. X moves aft, Y up and Z across the cabin.",
              signed,
              "m",
              true
            );
          const delta = ["X", "Y", "Z"].map((axis) => offset(axis) || 0);
          return {
            ...person,
            at: person.at.map((p, axis) => p + delta[axis]) as Point,
          };
        });
        if (!s.fields.some((f) => f.error)) {
          scene.people = people;
          s.ready = true;
          if (free?.faults && seatFaults(scene, people))
            problems.push(
              "The seats do not fit this fuselage. Change the fuselage, cabin or seat sizes."
            );
        }
      }
    } else if (total > 32)
      s.notes.push("The viewer supports up to 32 occupants.");
    s.notes.push(
      "FAR Part 23 § 23.771 (Sadraey, Aircraft Design, 2012, ch. 8, p. 451, Fig. 8.18) requires pilots and aerodynamic controls to stay clear of ±5° from the plane of rotation of any inboard propeller; avoiding passenger seats there is also recommended.",
      "Seat positions do not change the mass balance. Use the Cabin view to inspect each row."
    );
    if (scene.cabin) {
      const cabinNotes = sections.find(({ id }) => id === "cabin")!.notes;
      const rows = scene.people?.map((person) => person.row) ?? [];
      const seats = Math.max(
        0,
        ...rows.map((r) => rows.filter((j) => j === r).length)
      );
      if (scene.cabin.width < seats * uprightSeating.perSeat * inch)
        cabinNotes.push("Below the recommended width for " + seats + " abreast.");
      if (!d.glider && scene.cabin.height < uprightSeating.height * inch)
        cabinNotes.push("Below the recommended upright height.");
    }
  }
  {
    const { s, guess, field, shared, fact, resolved } = part(
      "tanks",
      "Fuel tanks"
    );
    const n = shared("nTanks", "Tanks", "Separate fuel tanks carried.", "", {
      value: 2,
      basis: "One tank in each wing.",
    });
    Object.assign(
      guess,
      tankEstimates(n, d.fuel && (d.fuel * 3.785411784) / 1000, scene)
    );
    const x = field("x", "Centre station", lengthHint, signed),
      y = field("y", "Centre height", heightHint, signed);
    const z =
      n > 1
        ? field(
            "z",
            "Pair offset",
            "Distance from the centreline to the first tank on each side."
          )
        : 0;
    const step =
      n > 3
        ? field(
            "step",
            "Pair spacing",
            "Distance to the next tank farther out on each side."
          )
        : 0;
    const size: Point = [
      field("length", "Length", "Outside length along the aircraft."),
      field("height", "Depth", "Outside vertical dimension."),
      field("width", "Width", "Outside dimension along the span."),
    ];
    if (n > 32) s.notes.push("The viewer supports up to 32 tanks.");
    else if (resolved(n, x, y, z, step, ...size)) {
      const sweep = scene.wing ? Math.tan(rad(scene.wing.sweep)) : 0;
      const dihedral = scene.wing ? Math.tan(rad(scene.wing.dihedral)) : 0;
      scene.tanks = Array.from({ length: n }, (_, i) => {
        const tz =
          i === n - 1 && n % 2
            ? 0
            : (i % 2 ? 1 : -1) * (z + Math.floor(i / 2) * step);
        const r = Math.abs(tz);
        return {
          size,
          at: [x + r * sweep, y + r * dihedral, tz],
        };
      });
      s.ready = true;
      const litres = size[0] * size[1] * size[2] * n * 1000;
      fact(
        "Box volume",
        litres.toFixed(1) + " L",
        "Tank count × length × width × depth. This is an outer bound on capacity."
      );
      if (d.fuel !== null) {
        const required = d.fuel * 3.785411784;
        fact(
          "Mission fuel",
          required.toFixed(1) + " L",
          "Fuel volume in US gallons × 3.785411784."
        );
        if (required > litres)
          s.notes.push(
            "The tank envelopes are too small for the mission fuel."
          );
      }
    }
    s.notes.push(
      "Tanks are mirrored in pairs and follow wing sweep and dihedral from the root station and height. An odd tank sits on the centreline. Box volume makes no allowance for walls or unusable fuel."
    );
  }
  {
    const { s, guess, shared, value, field, resolved, fact } = part(
      "gear",
      "Landing gear"
    );
    const tyre = tyreEstimates(d.type, d.mtow);
    const inches = (
      key: LayoutInputKey,
      label: string,
      hint: string,
      standIn?: Estimate
    ) => shared(key, label, hint, "in", standIn) * inch;
    const width = inches(
        "tyreWidthIn",
        "Tyre width",
        "Drag uses it for the frontal area of the gear.",
        tyre.width
      ),
      diameter = inches(
        "tyreDiameterIn",
        "Tyre diameter",
        "Outside diameter, unloaded.",
        tyre.diameter
      );
    Object.assign(guess, gearEstimates(scene, { diameter, width }));
    const legs = legEstimates(scene, {
      axle: value("axle", signed),
      nose: value("nose", signed),
      track: value("track"),
    });
    const mainLeg = inches(
        "lMainGearIn",
        "Main strut",
        "Length of each main leg.",
        legs.main
      ),
      noseLeg = inches(
        "lNoseGearIn",
        "Nose strut",
        "Length of the nose leg.",
        legs.nose
      );
    const nose = field("nose", "Nose axle", lengthHint, signed),
      main = field("main", "Main axle", lengthHint, signed);
    const track = field(
      "track",
      "Main track",
      "Distance between main wheel centres."
    );
    const axle = field("axle", "Axle height", heightHint, signed);
    if (resolved(width, diameter, mainLeg, noseLeg, nose, main, track, axle)) {
      scene.gear = {
        width,
        diameter,
        mainLeg,
        noseLeg,
        nose,
        main,
        track,
        axle,
      };
      s.ready = true;
      if (scene.prop && scene.engines)
        fact(
          "Disc clearance",
          metres(
            scene.engines[0].at[1] -
              scene.prop.diameter / 2 -
              axle +
              diameter / 2
          ),
          "Shaft height minus propeller radius minus ground height, with unloaded tyres and vertical struts."
        );
    }
    s.notes.push(
      "All three wheels use one tyre size. Legs are shown vertical and unloaded."
    );
  }
  sections.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
  return { scene, sections, finish, warnings: [...problems, ...checks(scene)] };
}

export const layoutChoicesKey = (projectId: string) =>
  "design:layout:v1:" + projectId;

/** What was entered on the layout sheet of a project. */
export function storedLayoutChoices(projectId: string): LayoutChoices {
  try {
    return JSON.parse(
      window.localStorage.getItem(layoutChoicesKey(projectId)) ?? "{}"
    ) as LayoutChoices;
  } catch {
    return {};
  }
}

const nothing = () => {};

/**
 * The estimate of each size Component weights and Drag share with the layout,
 * for the sizes nobody has confirmed. A size with no rule for this class of
 * aircraft is left out.
 */
export const layoutEstimatesAtom = atom((get) => {
  const design = get(liveDesignAtom);
  return (choices: LayoutChoices) => {
    const { sections } = assemble(design, choices, nothing, {
      drafts: {},
      set: nothing,
      confirm: nothing,
    });
    const found: Partial<Record<LayoutInputKey, Estimate>> = {};
    for (const { id, estimate, value, basis, cite } of sections.flatMap(
      ({ fields }) => fields
    ))
      if (estimate && basis && isLayoutInputKey(id))
        found[id] = { value: Number(value), basis, cite };
    return found;
  };
});
