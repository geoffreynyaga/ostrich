import { boomPairs, readBoom } from "./boom";
import {
  exposedArea,
  FIN,
  FOREPLANE,
  geometryOf,
  TAILPLANE,
  type Body,
  type Geometry,
  type Surface,
} from "./designFields";
import {
  installedEngine,
  isPetrol,
  selectedEngine,
  selectedLiftBattery,
} from "./engine";
import { aboveBoom, balance, drawnSize, type Part } from "./equipment";
import type { Evaluation } from "./evaluate";
import {
  bodyCutAt,
  bodyCuts,
  bodyLoop,
  bodyVolume,
  bodyWettedArea,
  raisedTailX,
  sideArea,
} from "./geometry";
import { selectedHardware } from "./hardware";
import { partInertia } from "./inertia";
import { MATERIAL_ID } from "./layoutFields";
import type { GearPair } from "./landingGear";
import { hasLiftRotors, selectedLift } from "./liftSystem";
import { partFaces, seatOf, SMOOTH, type Point } from "./mesh";
import { cgRange } from "./balanceLimits";
import { pointMass } from "./packaging";
import { payloadPlan } from "./payloadFields";
import { discsOf } from "./propellerClearance";
import { referenceDimensions } from "./referenceAirframes";
import { AVIONICS_PARTS } from "./referenceParts";
import {
  bodySide,
  readRibs,
  type Ribs,
  type RibSet,
  ribHasSparHole,
  ribsKg,
} from "./ribs";
import { readSpar, sparLine, sparPlaneAxes, sparRoom } from "./spar";
import { sectionHeights, surfaceThickness } from "./section";
import type { Draft } from "./study";
import { MM_PER_M, tubeKg } from "./tube";
import { sectionAt, solveLattice } from "./vortexLattice";

const BODY_EXPORT_CUTS = 40;
const EPS = 1e-6;

const LANDING_GEAR = "landing gear";

/** Parts and details the app does not model yet; listed so readers know they are undecided. */
const NOT_MODELLED: readonly string[] = [
  "body skin thickness",
  "formers and bulkheads",
  "hatches and access openings",
  "equipment and battery trays",
  "wing skin thickness and layup",
  "wing-to-body joint and removable wing panels",
  "built trailing edge thickness",
  "control surface hinges, gaps, horns and pushrods",
  "tailplane structure and joint",
  "fin structure and joint",
  "rear spar, shear web and torsion path",
  "rib lightening and wiring holes",
  "lift boom mounts and spar-to-boom joints",
  "motor can and shaft dimensions",
  "motor thrust line angle",
  "propeller blade count and blade shape",
  "propeller spinner",
  "cruise motor mount and firewall",
  "lift propeller turning direction",
  "lift motor mounts",
  "lift controller sizes and positions",
  "controller cooling vents",
  "battery retention, connectors and plug clearance",
  "camera lens, field of view, gimbal and window",
  "GPS, compass, antennas, pitot probe and radio link placement",
  "elevator and rudder servos, servo assignments, arms and pockets",
  "wiring routes, gauges and connectors",
  LANDING_GEAR,
  "landing gear mounts",
  "fasteners, inserts and adhesives",
  "skin material properties, layup and core",
];

/** What nothing here models, given the parts this study has. */
export const notModelled = (parts: Part[]) =>
  NOT_MODELLED.filter(
    (name) => name !== LANDING_GEAR || !parts.some(({ gear }) => gear)
  );

/** The landing gear, once every entry it depends on is confirmed. */
export function landingGearExport(parts: Part[]) {
  const standing = parts.filter((part): part is Part & { gear: GearPair } =>
    Boolean(part.gear)
  );
  if (!standing.length) return null;
  const { gear: plan } = standing[0].gear;
  return {
    type: plan.type,
    groundZMm: plan.groundZ * MM_PER_M,
    bellyZMm: plan.bellyZ * MM_PER_M,
    lowestPoint: plan.lowest.name,
    lowestZMm: plan.lowest.z * MM_PER_M,
    propellerZMm:
      plan.propellerZ === null ? null : plan.propellerZ * MM_PER_M,
    propellerTurnsOnGround: plan.turns,
    clearanceMm: plan.clearanceM * MM_PER_M,
    bendMm: plan.strokeM * MM_PER_M,
    kg: plan.kg,
    pairs: standing.map(({ id, gear }) => ({
      id,
      heightMm: gear.heightM * MM_PER_M,
      topHalfWidthMm: gear.innerM * MM_PER_M,
      footHalfWidthMm: gear.footM * MM_PER_M,
      ...(gear.plate && {
        plate: { ...gear.plate, material: gear.plate.material.id },
      }),
      ...(gear.load && {
        load: {
          forceN: gear.load.forceN,
          loadG: gear.load.loadG,
          bendMm: gear.load.strokeM * MM_PER_M,
          stressMpa: gear.load.stressMpa,
          strengthUsed: gear.load.used,
        },
      }),
    })),
  };
}

const toMm = ([x, y, z]: Point): Point => [
  x * MM_PER_M,
  y * MM_PER_M,
  z * MM_PER_M,
];

function splitProduct(fullName: string): { name: string; maker: string } {
  if (fullName.startsWith("DLE")) return { name: fullName, maker: "DLE" };
  const space = fullName.indexOf(" ");
  if (space < 0) return { name: fullName, maker: fullName };
  return {
    maker: fullName.slice(0, space),
    name: fullName.slice(space + 1),
  };
}

function cutAtMm(body: Body, along: number) {
  const { width, height, radius, centre } = bodyCutAt(body, along);
  return {
    xMm: (body.noseX + along) * MM_PER_M,
    widthMm: width * MM_PER_M,
    heightMm: height * MM_PER_M,
    cornerRadiusMm: radius !== null ? radius * MM_PER_M : null,
    centreZMm: centre * MM_PER_M,
  };
}

function tailBoomOf(body: Body) {
  const raisedX = raisedTailX(body);
  if (raisedX === null) return null;
  let fromX = raisedX;
  const { sections } = body;
  if (sections && sections.length >= 2) {
    const { rise } = sections[sections.length - 1];
    let start = sections.length - 1;
    while (start > 0 && sections[start - 1].rise === rise) start -= 1;
    if (start < sections.length - 1)
      fromX = body.noseX + sections[start].at * body.length;
  }
  return {
    fromXMm: fromX * MM_PER_M,
    toXMm: (body.noseX + body.length) * MM_PER_M,
    centreZMm: bodyCutAt(body, body.length).centre * MM_PER_M,
    partOf: "body" as const,
  };
}

/** Body cross-sections, interpolated cuts, end faces, tail boom, volume and area. */
export function bodyExport(body: Body | null) {
  if (!body) return null;
  const sectioned = Boolean(body.sections);
  return {
    sectionShape: sectioned
      ? ("rounded-rectangle" as const)
      : ("ellipse" as const),
    interpolation: sectioned
      ? ("monotone-cubic-fritsch-butland" as const)
      : ("ellipsoid" as const),
    noseEnd: sectioned ? ("flat" as const) : ("point" as const),
    tailEnd: sectioned ? ("flat" as const) : ("point" as const),
    volumeM3: bodyVolume(body),
    wettedM2: bodyWettedArea(body),
    sections: body.sections
      ? body.sections.map(({ at }) => cutAtMm(body, at * body.length))
      : null,
    cuts: bodyCuts(body, BODY_EXPORT_CUTS).map((along) => cutAtMm(body, along)),
    tailBoom: tailBoomOf(body),
  };
}

function wingMountOf(wing: Surface, body: Body | null) {
  if (!body) return null;
  const [root] = wing.stations;
  const { centre, height } = bodyCutAt(
    body,
    root.x + root.chord / 2 - body.noseX
  );
  const offset = -centre;
  if (Math.abs(offset) <= height * 0.15) return "mid" as const;
  return offset > 0 ? ("high" as const) : ("low" as const);
}

function horizontalSurfaceExport(
  surface: Surface,
  body: Body | null,
  wingThickness: number
) {
  const [root] = surface.stations;
  const { centre } = seatOf(surface, body);
  const thickness = surfaceThickness(surface, wingThickness);
  return {
    rootLeadingEdgeMm: [root.x * MM_PER_M, 0, centre * MM_PER_M] as Point,
    rootZMm: centre * MM_PER_M,
    thicknessShare: thickness,
    thicknessMm: thickness * root.chord * MM_PER_M,
    incidenceDeg: 0,
    twistDeg: 0,
    dihedralDeg: surface.dihedralDeg,
    tipShape: "flat" as const,
  };
}

function finBasisOf(draft: Draft, fin: Surface): string | null {
  const reference = referenceDimensions(draft)?.get(FIN.span);
  if (!reference) return null;
  const tipY = fin.stations[fin.stations.length - 1].y;
  return Math.abs(tipY - reference.value) < EPS ? reference.basis : null;
}

/** Positions, datums, incidence, twist and thickness of the wing and tail surfaces. */
export function surfacesExport(draft: Draft, geometry: Geometry) {
  const { wing, body, surfaces, mac, thickness } = geometry;
  if (!wing || thickness === null) return null;
  const [root] = wing.stations;
  const wingSeat = seatOf(wing, body);
  const tailplane = surfaces.find(({ id }) => id === TAILPLANE.id) ?? null;
  const foreplane = surfaces.find(({ id }) => id === FOREPLANE.id) ?? null;
  const fin = surfaces.find(({ id }) => id === FIN.id) ?? null;

  const finData = (() => {
    if (!fin) return null;
    const [finRoot] = fin.stations;
    const tip = fin.stations[fin.stations.length - 1];
    const { base, centre } = seatOf(fin, body);
    const finThickness = surfaceThickness(fin, thickness);
    return {
      rootLeadingEdgeMm: [finRoot.x * MM_PER_M, 0, base * MM_PER_M] as Point,
      baseZMm: base * MM_PER_M,
      tipZMm: (base + tip.y) * MM_PER_M,
      footZMm: (base > centre ? centre : base) * MM_PER_M,
      thicknessShare: finThickness,
      thicknessMm: finThickness * finRoot.chord * MM_PER_M,
      tipShape: "flat" as const,
      basis: finBasisOf(draft, fin),
    };
  })();

  return {
    wing: {
      rootLeadingEdgeMm: [
        root.x * MM_PER_M,
        0,
        wingSeat.centre * MM_PER_M,
      ] as Point,
      mount: wingMountOf(wing, body),
      bodySideYMm: body ? bodySide(body, root) * MM_PER_M : null,
      exposedAreaM2: exposedArea(wing, body),
      centreSection: body ? ("continuous" as const) : null,
      quarterChordXMm: mac ? (mac.x + 0.25 * mac.chord) * MM_PER_M : null,
      incidenceDeg: 0,
      twistDeg: 0,
      tipShape: "flat" as const,
    },
    tailplane: tailplane
      ? horizontalSurfaceExport(tailplane, body, thickness)
      : null,
    ...(foreplane
      ? { foreplane: horizontalSurfaceExport(foreplane, body, thickness) }
      : {}),
    fin: finData,
  };
}

/** Spar line, size, largest fitting diameter and total mass for both halves. */
export function sparExport(preview: Draft, wing: Surface, thickness: number) {
  const spar = readSpar(preview);
  if (spar.status !== "ok") return null;
  const rightHalf = sparLine(wing);
  const [from, to] = rightHalf;
  const lengthM = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  return {
    rightHalf,
    outerMm: spar.tube.outerMm,
    wallMm: spar.tube.wallMm,
    material: spar.tube.material.id,
    largestFitMm: sparRoom(wing, thickness).depthMm,
    kg: 2 * tubeKg(spar.tube, lengthM),
  };
}

function boomRibIndexesOf(
  places: number[],
  parts: Part[],
  thicknessMm: number
) {
  const halfRib = thicknessMm / 2 / MM_PER_M;
  const targets = boomPairs(parts).flatMap(([front]) => {
    const boomMm = front.jointMm ?? front.boomMm;
    if (!boomMm) return [];
    const y = Math.abs(front.point[1]);
    const halfBoom = boomMm / 2 / MM_PER_M;
    return [y - halfBoom - halfRib, y + halfBoom + halfRib];
  });
  return places.flatMap((y, index) =>
    targets.some((target) => Math.abs(y - target) < EPS) ? [index] : []
  );
}

/** Rib positions, outline rules, spar hole, mass and boom-supporting indexes. */
export function ribsExport(
  preview: Draft,
  { on: wing, plan, formula }: RibSet,
  thickness: number,
  parts: Part[],
  ribs: Ribs
) {
  if (plan.status !== "ok") return null;
  const spar = readSpar(preview);
  const plane = spar.status === "ok" ? sparPlaneAxes(wing) : null;
  const hasHole =
    spar.status === "ok" &&
    plane !== null &&
    plan.places.some((y) =>
      ribHasSparHole(
        wing,
        thickness,
        y,
        ribs.thicknessMm,
        spar.tube.outerMm,
        plane
      )
    );
  return {
    formula,
    eachSideY: plan.places,
    thicknessMm: ribs.thicknessMm,
    material: ribs.material.id,
    outline: "wing-section" as const,
    skinAllowanceMm: 0,
    sparHoleMm: hasHole && spar.status === "ok" ? spar.tube.outerMm : null,
    sparHoleClearanceMm: hasHole ? 0 : null,
    kg: ribsKg(preview, wing, thickness, plan.places, ribs),
    boomRibIndexes: boomRibIndexesOf(plan.places, parts, ribs.thicknessMm),
  };
}

function boomThroughWing(
  from: Point,
  to: Point,
  wing: Surface,
  thickness: number
): boolean {
  const absY = Math.abs(from[1]);
  const tipY = wing.stations[wing.stations.length - 1].y;
  if (absY > tipY) return false;
  const { x: le, chord } = sectionAt(wing, absY);
  const [minX, maxX] = [Math.min(from[0], to[0]), Math.max(from[0], to[0])];
  if (maxX <= le || minX >= le + chord) return false;
  const wingZ = absY * Math.tan((wing.dihedralDeg * Math.PI) / 180);
  const z = (from[2] + to[2]) / 2;
  const heightsAt = sectionHeights(wing.airfoil, thickness);
  const sample = (at: number) => heightsAt(at);
  const [bottom, top] = [0.25, 0.35, 0.5].reduce(
    ([lo, hi], at) => {
      const [b, t] = sample(at);
      return [Math.min(lo, b), Math.max(hi, t)];
    },
    [Infinity, -Infinity]
  );
  return z >= wingZ + bottom * chord - EPS && z <= wingZ + top * chord + EPS;
}

/** Lift boom endpoints, wall, offsets, route through the wing, overhang and mass. */
export function boomsExport(
  preview: Draft,
  wing: Surface,
  body: Body | null,
  thickness: number,
  parts: Part[]
) {
  const reading = readBoom(preview);
  if (reading.status !== "ok") return [];
  const { tube } = reading;
  const rootSide = body ? bodySide(body, wing.stations[0]) : null;
  return boomPairs(parts).map((pair) => {
    const [from, to] = pair.map((part): Point => {
      const [x, y, z] = part.point;
      return [x, y, z - aboveBoom(part, tube.outerMm) / MM_PER_M];
    });
    const lengthM = Math.hypot(
      to[0] - from[0],
      to[1] - from[1],
      to[2] - from[2]
    );
    const absY = Math.abs(from[1]);
    const frontSize = drawnSize(pair[0]);
    return {
      from,
      to,
      outerMm: tube.outerMm,
      wallMm: tube.wallMm,
      material: tube.material.id,
      lengthMm: lengthM * MM_PER_M,
      fromCentrelineMm: absY * MM_PER_M,
      fromBodySideMm: rootSide !== null ? (absY - rootSide) * MM_PER_M : null,
      throughWing: boomThroughWing(from, to, wing, thickness),
      overhangMm: frontSize ? frontSize[0] / 2 : null,
      kg: tubeKg(tube, lengthM),
    };
  });
}

function propExport(part: Part) {
  const sizeMm = drawnSize(part);
  const propDiameterMm =
    part.propDiameterMm ?? part.estimate?.propDiameterMm ?? null;
  const discs = discsOf({ ...part, sizeMm, propDiameterMm });
  if (!discs.length) return null;
  const format = (disc: (typeof discs)[number]) => {
    const { axis, level, centre } = disc;
    if (axis === 2) {
      return {
        plane: "xy" as const,
        at: [centre[0], centre[1], level] as Point,
        side: "top" as const,
      };
    }
    return {
      plane: "yz" as const,
      at: [level, centre[1], centre[2]] as Point,
      side: part.pusher ? ("back" as const) : ("front" as const),
    };
  };
  if (part.tilts && discs.length === 2) {
    const hover = discs.find(({ axis }) => axis === 2);
    const cruise = discs.find(({ axis }) => axis === 0);
    if (cruise && hover) return { ...format(cruise), hover: format(hover) };
  }
  return format(discs[0]);
}

function sameSize(a: Point | null, b: Point): boolean {
  return Boolean(a && a.every((value, i) => Math.abs(value - b[i]) < 1e-4));
}

function kgBasisOf(
  part: Part,
  hasHardware: boolean,
  hasEngineInstall: boolean,
  hasLift: boolean,
  hasLiftBattery: boolean
) {
  if (part.kg === null) return null;
  if (part.group === "Payload") return "entered" as const;
  if (part.kind === "fuel" || part.kind === "gear")
    return "calculated" as const;
  if (part.kind === "battery") {
    if (hasHardware || hasLiftBattery) return "product" as const;
    return "calculated" as const;
  }
  if (part.kind === "motor") {
    if (part.id === "engine") {
      return hasEngineInstall
        ? ("product-plus-entered" as const)
        : ("budget-share" as const);
    }
    return hasHardware ? ("product" as const) : ("budget-share" as const);
  }
  if (part.kind === "esc") {
    return hasHardware ? ("product" as const) : ("budget-share" as const);
  }
  if (part.kind === "lift") {
    return hasLift ? ("product" as const) : ("budget-share" as const);
  }
  return "budget-share" as const;
}

function kgIncludesOf(
  part: Part,
  hasEngineInstall: boolean
): string[] | undefined {
  if (part.kind === "lift") return ["motor", "propeller", "esc"];
  if (part.kind === "motor") {
    if (part.id === "engine") {
      return hasEngineInstall
        ? ["engine", "exhaust", "ignition", "propeller", "installation"]
        : ["engine", "propeller"];
    }
    return ["motor", "propeller"];
  }
  return undefined;
}

/** Equipment list with propeller discs, motor geometry, products and mass meaning. */
export function partsExport(draft: Draft, parts: Part[]) {
  const kit = selectedHardware(draft);
  const petrol = isPetrol(draft);
  const engine = selectedEngine(draft);
  const engineInstall = installedEngine(draft);
  const lift = selectedLift(draft);
  const liftBattery = selectedLiftBattery(draft);
  const batteryProduct = liftBattery ?? kit?.battery ?? null;
  const payloadKindChosen = Boolean(
    draft.choices.payloadShape && !draft.provisional.includes("payloadShape")
  );

  return parts.map((part) => {
    const {
      id,
      name,
      kind,
      group,
      point,
      kg,
      sizeMm,
      estimate,
      pusher,
      tilts,
    } = part;
    const propDiameterMm = part.propDiameterMm ?? estimate?.propDiameterMm;
    const propPitchMm = part.propPitchMm ?? null;
    const kgBasis = kgBasisOf(
      part,
      Boolean(kit),
      Boolean(engineInstall),
      Boolean(lift),
      Boolean(liftBattery)
    );
    const kgIncludes = kgIncludesOf(part, Boolean(engineInstall));
    const hasProp = kind === "motor" || kind === "lift";
    const prop = hasProp ? propExport(part) : null;

    const shapeInfo = (() => {
      if (kind === "lift") {
        return {
          shape: "cylinder" as const,
          axis: "z" as const,
          includesShaft: true,
          parkedAlong: "x" as const,
        };
      }
      if (kind === "motor") {
        return {
          shape:
            id === "engine" || petrol
              ? ("box" as const)
              : ("cylinder" as const),
          axis: "x" as const,
          includesShaft: true,
        };
      }
      return {};
    })();

    const productInfo = (() => {
      if (kind === "motor") {
        if (id === "engine") {
          return {
            product: engine ? engine.name : null,
            maker: engine ? splitProduct(engine.name).maker : null,
          };
        }
        return {
          product: kit ? kit.motor.name : null,
          maker: kit ? splitProduct(kit.motor.name).maker : null,
          propProduct: kit ? kit.prop.name : null,
          propMaker: kit ? splitProduct(kit.prop.name).maker : null,
        };
      }
      if (kind === "lift") {
        return {
          product: lift ? lift.sources[0].name : null,
          maker: lift ? splitProduct(lift.sources[0].name).maker : null,
          propProduct: lift ? lift.sources[1].name : null,
          propMaker: lift ? splitProduct(lift.sources[1].name).maker : null,
          escProduct: lift ? lift.sources[2].name : null,
          escMaker: lift ? splitProduct(lift.sources[2].name).maker : null,
        };
      }
      if (kind === "esc") {
        return {
          product: kit ? kit.esc.name : null,
          maker: kit ? splitProduct(kit.esc.name).maker : null,
          maxA: kit ? kit.esc.maxA : null,
        };
      }
      if (kind === "battery") {
        return {
          product: batteryProduct ? batteryProduct.name : null,
          maker: batteryProduct
            ? splitProduct(batteryProduct.name).maker
            : null,
          volts: batteryProduct ? batteryProduct.volts : null,
          wh: batteryProduct ? batteryProduct.wh : null,
          maxA: batteryProduct ? batteryProduct.maxA : null,
          ...(batteryProduct?.pulseA ? { pulseA: batteryProduct.pulseA } : {}),
        };
      }
      if (kind in AVIONICS_PARTS) {
        const ref = AVIONICS_PARTS[kind as keyof typeof AVIONICS_PARTS];
        const matchesRef = !sizeMm || sameSize(sizeMm, ref.sizeMm);
        return { sizeReference: matchesRef ? ref.name : null };
      }
      return {};
    })();

    return {
      id,
      name,
      kind,
      group,
      at: point,
      sizeMm: drawnSize(part),
      propDiameterMm: propDiameterMm ?? null,
      propPitchMm,
      ...(hasProp ? { prop } : {}),
      pusher,
      tilts,
      ...shapeInfo,
      ...(group === "Payload" ? { kindChosen: payloadKindChosen } : {}),
      ...(pointMass(part) ? { massPointOnly: true } : {}),
      kg,
      kgBasis,
      ...(kgIncludes ? { kgIncludes } : {}),
      ...productInfo,
      estimated: [
        ...(part.provisional || part.invalid ? ["at"] : []),
        ...(!sizeMm && estimate ? ["sizeMm"] : []),
        ...(part.propDiameterMm === null && propDiameterMm
          ? ["propDiameterMm"]
          : []),
        ...(prop && (!sizeMm || part.propDiameterMm === null) ? ["prop"] : []),
        ...(group === "Payload" && !payloadKindChosen ? ["kind"] : []),
      ],
      basis: sizeMm ? undefined : estimate?.name,
    };
  });
}

/** Name and maker of every chosen catalogue product, or null when not chosen. */
export function productsExport(draft: Draft) {
  const petrol = isPetrol(draft);
  const kit = selectedHardware(draft);
  const engine = selectedEngine(draft);
  const lift = selectedLift(draft);
  const battery = selectedLiftBattery(draft) ?? kit?.battery ?? null;
  const liftActive = hasLiftRotors(draft);
  const describe = (fullName: string | null) =>
    fullName ? splitProduct(fullName) : null;

  return {
    ...(petrol
      ? { cruiseEngine: describe(engine?.name ?? null) }
      : {
          cruiseMotor: describe(kit?.motor.name ?? null),
          cruisePropeller: describe(kit?.prop.name ?? null),
          cruiseEsc: describe(kit?.esc.name ?? null),
        }),
    battery: describe(battery?.name ?? null),
    ...(liftActive
      ? {
          liftMotor: describe(lift?.sources[0].name ?? null),
          liftPropeller: describe(lift?.sources[1].name ?? null),
          liftEsc: describe(lift?.sources[2].name ?? null),
        }
      : {}),
  };
}

/** Offset of a nose-mounted cruise motor axis from the nose face centre. */
export function mountsExport(body: Body | null, parts: Part[]) {
  if (!body) return { cruiseMotor: null };
  const noseMotor = parts.find(
    ({ kind, pusher, tilts, point }) =>
      kind === "motor" &&
      !pusher &&
      !tilts &&
      Math.abs(point[1]) < EPS &&
      point[0] <= body.noseX + EPS
  );
  if (!noseMotor) return { cruiseMotor: null };
  const { centre } = bodyCutAt(body, 0);
  return {
    cruiseMotor: {
      offsetFromNoseCentreMm: [
        noseMotor.point[1] * MM_PER_M,
        (noseMotor.point[2] - centre) * MM_PER_M,
      ] as [number, number],
    },
  };
}

function distToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  const t =
    lenSq > 0
      ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / lenSq))
      : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function pointInPolygon(px: number, py: number, poly: [number, number][]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const crosses =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

function circleToPolygonMm(
  cx: number,
  cy: number,
  radius: number,
  poly: [number, number][]
) {
  let minEdge = Number.POSITIVE_INFINITY;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[(i + 1) % poly.length];
    const d = distToSegment(cx, cy, ax, ay, bx, by);
    if (d < minEdge) minEdge = d;
  }
  const signed = pointInPolygon(cx, cy, poly) ? -minEdge : minEdge;
  return (signed - radius) * MM_PER_M;
}

function halfSurfacePolygon({ stations }: Surface): [number, number][] {
  return [
    ...stations.map(({ x, y }): [number, number] => [x, y]),
    ...[...stations]
      .reverse()
      .map(({ x, y, chord }): [number, number] => [x + chord, y]),
  ];
}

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
    },
  };
}

/** Geometric intersections between structural tubes that box checks miss. */
export function conflictsExport(
  spar: ReturnType<typeof sparExport>,
  booms: ReturnType<typeof boomsExport>
) {
  if (!spar || !booms.length) return [];
  const [sparFrom, sparTo] = spar.rightHalf;
  if (!(sparTo[1] > 0)) return [];
  const hits: { between: [string, string]; at: Point }[] = [];
  for (const boom of booms) {
    const { from, to, outerMm } = boom;
    const y = from[1];
    const absY = Math.abs(y);
    if (absY > sparTo[1]) continue;
    const t = absY / sparTo[1];
    const sparX = sparFrom[0] + t * (sparTo[0] - sparFrom[0]);
    const sparZ = sparFrom[2] + t * (sparTo[2] - sparFrom[2]);
    const [minX, maxX] = [Math.min(from[0], to[0]), Math.max(from[0], to[0])];
    const boomZ = (from[2] + to[2]) / 2;
    if (
      sparX >= minX &&
      sparX <= maxX &&
      Math.abs(boomZ - sparZ) < (spar.outerMm + outerMm) / (2 * MM_PER_M)
    ) {
      hits.push({
        between: ["spar", "boom"],
        at: [sparX, y, (sparZ + boomZ) / 2],
      });
    }
  }
  return hits;
}

/** Outer bounding boxes of the airframe alone and with drawn equipment and swept discs. */
export function extentsExport(
  geometry: Geometry,
  thickness: number,
  parts: Part[]
) {
  const airframeMin: Point = [Infinity, Infinity, Infinity];
  const airframeMax: Point = [-Infinity, -Infinity, -Infinity];
  const grow = (min: Point, max: Point, p: Point) => {
    for (let i = 0; i < 3; i++) {
      if (p[i] < min[i]) min[i] = p[i];
      if (p[i] > max[i]) max[i] = p[i];
    }
  };
  for (const { faces } of partFaces(geometry, thickness, SMOOTH))
    for (const face of faces)
      for (const point of face) grow(airframeMin, airframeMax, point);

  const min: Point = [...airframeMin];
  const max: Point = [...airframeMax];
  for (const part of parts) {
    if (pointMass(part)) continue;
    const sizeMm = drawnSize(part);
    if (sizeMm) {
      const half = sizeMm.map((n) => n / (2 * MM_PER_M)) as Point;
      grow(min, max, [
        part.point[0] - half[0],
        part.point[1] - half[1],
        part.point[2] - half[2],
      ]);
      grow(min, max, [
        part.point[0] + half[0],
        part.point[1] + half[1],
        part.point[2] + half[2],
      ]);
    }
    const propDiameterMm =
      part.propDiameterMm ?? part.estimate?.propDiameterMm ?? null;
    for (const { axis, level, centre, radius } of discsOf({
      ...part,
      sizeMm,
      propDiameterMm,
    })) {
      const low: Point = [
        axis === 0 ? level : centre[0] - radius,
        axis === 1 ? level : centre[1] - radius,
        axis === 2 ? level : centre[2] - radius,
      ];
      const high: Point = [
        axis === 0 ? level : centre[0] + radius,
        axis === 1 ? level : centre[1] + radius,
        axis === 2 ? level : centre[2] + radius,
      ];
      grow(min, max, low);
      grow(min, max, high);
    }
  }
  return { min, max, airframeMin, airframeMax };
}

/** Airframe material label and structural material properties used by tubes and ribs. */
export function materialsExport(
  draft: Draft,
  preview: Draft,
  parts: Part[]
) {
  const materials: Record<
    string,
    {
      label: string;
      densityKgM3: number;
      modulusGpa?: number;
      strengthMpa?: number;
      source: string;
    }
  > = {};
  const used = [
    ...[readSpar(preview), readBoom(preview)].flatMap((reading) =>
      reading.status === "ok" ? reading.tube.material : []
    ),
    ...parts.flatMap(({ gear }) => gear?.plate?.material ?? []),
  ];
  for (const material of used) {
    const { id, label, density, modulusGpa, strengthMpa, cite } = material;
    materials[id] = {
      label,
      densityKgM3: density,
      modulusGpa,
      strengthMpa,
      source: cite,
    };
  }
  const ribs = readRibs(preview);
  if (ribs.status === "ok" && !(ribs.ribs.material.id in materials)) {
    const { id, label, density, cite } = ribs.ribs.material;
    materials[id] = { label, densityKgM3: density, source: cite };
  }
  return {
    material: draft.choices[MATERIAL_ID]?.trim() || null,
    materialSetsMass: false,
    materials,
  };
}

const GROUP_KEYS: Record<string, string> = {
  Payload: "payload",
  Battery: "battery",
  Fuel: "fuel",
  Structure: "structure",
  Propulsion: "propulsion",
  "Lift rotors": "lift",
  Subsystems: "subsystems",
  Avionics: "avionics",
};

/** Takeoff and landing mass, group totals, and known versus remaining structure mass. */
export function massExport(
  draft: Draft,
  result: Evaluation | null,
  sparKg: number | null,
  ribsKgValue: number | null,
  boomsKg: number
) {
  if (!result) return null;
  const plan = payloadPlan(draft);
  const launchPayloadKg = plan.phases[0]?.massKg ?? 0;
  const landingPayloadKg = plan.landingKg ?? 0;
  const burnedFuelKg = result.energy.fuel
    ? result.energy.fuel.loadedKg - result.energy.fuel.reserveKg
    : 0;
  const landing =
    result.takeoffKg - (launchPayloadKg - landingPayloadKg) - burnedFuelKg;

  const groups: Record<string, number> = {};
  for (const { label, kg } of result.items) {
    groups[GROUP_KEYS[label] ?? label.toLowerCase()] = kg;
  }
  const structureKg = groups.structure ?? 0;
  const structureKnownKg = (sparKg ?? 0) + (ribsKgValue ?? 0) + boomsKg;
  return {
    takeoff: result.takeoffKg,
    landing,
    groups,
    structureKnownKg,
    structureLeftKg: structureKg - structureKnownKg,
  };
}

/** Centre of gravity, limits, neutral point, static margin, tail volumes and inertia. */
export function balanceAndInertiaExport(
  draft: Draft,
  partsLaunch: Part[],
  partsLanding: Part[]
) {
  const confirmed = geometryOf(draft);
  const { forwardMm, aftMm, crossed, invalid } = cgRange(
    draft,
    confirmed,
    partsLaunch
  );
  const cgLaunch = balance(partsLaunch);
  const cgLanding = balance(partsLanding);
  const complete = confirmed.wettedM2 !== null && confirmed.wing !== null;

  const lattice = complete ? solveLattice(confirmed, 16, 4) : null;
  const neutralPointM = lattice?.neutralX ?? null;
  const macChord = confirmed.mac?.chord ?? null;

  const staticMargin = (cg: Point | null) =>
    neutralPointM !== null && cg && macChord
      ? ((neutralPointM - cg[0]) / macChord) * 100
      : null;

  const surfaceArea = (surf: Surface) =>
    surf.vertical ? sideArea(surf.stations) : 2 * sideArea(surf.stations);
  const surfaceAcX = (surf: Surface) =>
    surf.stations[0].x + 0.25 * surf.stations[0].chord;

  const tailVolume = (() => {
    if (
      !confirmed.wing ||
      !confirmed.mac ||
      confirmed.areaM2 === null ||
      confirmed.spanM === null
    ) {
      return { horizontal: null, vertical: null };
    }
    const wingAcX = confirmed.mac.x + 0.25 * confirmed.mac.chord;
    const hTail = confirmed.surfaces.find(({ vertical }) => !vertical);
    const vTail = confirmed.surfaces.find(({ vertical }) => vertical);
    return {
      horizontal: hTail
        ? (surfaceArea(hTail) * Math.abs(surfaceAcX(hTail) - wingAcX)) /
          (confirmed.areaM2 * confirmed.mac.chord)
        : null,
      vertical: vTail
        ? (surfaceArea(vTail) * Math.abs(surfaceAcX(vTail) - wingAcX)) /
          (confirmed.areaM2 * confirmed.spanM)
        : null,
    };
  })();

  const inertia =
    complete && cgLaunch && confirmed.thickness !== null
      ? partInertia(partsLaunch, cgLaunch, confirmed, confirmed.thickness)
      : null;

  return {
    balance: {
      cgMm: {
        launch: cgLaunch ? toMm(cgLaunch) : null,
        landing: cgLanding ? toMm(cgLanding) : null,
      },
      cgLimitsMm:
        !invalid && !crossed && forwardMm !== null && aftMm !== null
          ? [forwardMm, aftMm]
          : null,
      neutralPointXMm: neutralPointM !== null ? neutralPointM * MM_PER_M : null,
      staticMarginPct: {
        launch: staticMargin(cgLaunch),
        landing: staticMargin(cgLanding),
      },
      tailVolume,
    },
    inertiaKgM2: inertia
      ? {
          roll: inertia.rollKgM2,
          pitch: inertia.pitchKgM2,
          yaw: inertia.yawKgM2,
          rollYaw: inertia.rollYawKgM2,
        }
      : null,
  };
}
