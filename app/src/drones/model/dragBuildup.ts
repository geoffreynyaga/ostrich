import { z } from "zod";

import { airfoilSection } from "../../domain/airfoil";
import { altitudeProfile } from "./altitudeFields";
import {
  dynamicViscosityPaS,
  airfoilProblem,
  speedOfSoundMps,
} from "./airfoil";
import { boomTubes, lengthOfBoom, readBoom } from "./boom";
import { exposedArea, geometryOf, type Surface } from "./designFields";
import { densityKgM3 } from "./energy";
import { equipment } from "./equipment";
import type { Evaluation } from "./evaluate";
import {
  numberOrUsual,
  readChoice,
  readNumber,
  type NumberField,
} from "./fields";
import {
  bodyCutAt,
  bodyWettedArea,
  cutReach,
  meanChord,
  stationAt,
} from "./geometry";
import { frontArea } from "./landingGear";
import { LAUNCH } from "./launchFields";
import {
  hasBooms,
  hasLiftRotors,
  rotorCount,
  liftMotors,
  selectedLift,
} from "./liftSystem";
import { pointMass } from "./packaging";
import { envelopeMm, MOUNT, payloadPlan } from "./payloadFields";
import { perimeterOf, sectionHeights, surfaceThickness } from "./section";
import { CRUISE_SPEED, FRICTION } from "./sizingFields";
import type { Draft } from "./study";
import { tailOf, type Tail } from "./tail";

const pct = z
  .number()
  .nonnegative("Enter 0 or more.")
  .max(100, "Keep the share at or below 100.");

export const WING_LAMINAR_SHARE: NumberField = {
  id: "dragWingLaminar",
  kind: "number",
  step: "drag",
  label: "Wing laminar share",
  unit: "%",
  optional: true,
  schema: pct,
  hint: "Share of wing chord with laminar boundary layer before transition.",
  typical: "15 to 40% for smooth composite or foam UAV wings at Re 100k–500k",
  range: [15, 40],
  cite: "Raymer, Aircraft Design, 6th ed., §12.5.3; Gundlach, §5.4",
};

export const BODY_LAMINAR_SHARE: NumberField = {
  id: "dragBodyLaminar",
  kind: "number",
  step: "drag",
  label: "Body laminar share",
  unit: "%",
  optional: true,
  schema: pct,
  hint: "Share of fuselage length with laminar flow.",
  typical: "5 to 15% for smooth drone fuselages",
  range: [5, 15],
  cite: "Raymer, Aircraft Design, 6th ed., §12.5.3",
};

export const EXCRESCENCE_SHARE: NumberField = {
  id: "dragExcrescence",
  kind: "number",
  step: "drag",
  label: "Leakage and misc",
  unit: "%",
  optional: true,
  schema: pct,
  hint: "Allowance for control horns, gaps, antennae, and fasteners on top of component drag.",
  typical: "5 to 10% for fixed-wing UAVs",
  range: [5, 10],
  cite: "Raymer, Aircraft Design, 6th ed., §12.5.9",
};

export const DRAG_FIELDS = [
  WING_LAMINAR_SHARE,
  BODY_LAMINAR_SHARE,
  EXCRESCENCE_SHARE,
];

export interface DragItem {
  id: string;
  label: string;
  reynolds: number | null;
  cf: number | null;
  formFactor: number | null;
  wettedM2: number | null;
  cd0: number;
  note: string;
}

export interface ExposedEquipmentItem {
  id: string;
  name: string;
  kind: string;
  /** Frontal area extending outside the airframe envelope, cm². */
  exposedFrontalCm2: number;
  /** Greatest linear protrusion outside the airframe skin, mm. */
  maxProtrusionMm: number;
  cdPi: number;
  interferenceQ: number;
  cd0: number;
}

export interface DragBuildup {
  status: "ok";
  items: DragItem[];
  /** Confirmed equipment items physically protruding outside the wing/body envelope. */
  exposedParts: ExposedEquipmentItem[];
  exposedEquipmentCd0: number;
  subtotalCd0: number;
  excrescenceCd0: number;
  totalCd0: number;
  equivalentCfe: number;
  enteredCfe: number | null;
  cruiseMach: number;
  wingMacRe: number;
  altitudeM: number;
  wingAreaM2: number;
  wettedM2: number;
}

export interface DragBlocked {
  status: "blocked";
  message: string;
  step?: "airfoil";
}

/** Drag over frontal area of a flat spring leg and of a round strut, and what their interference adds. Raymer 6th ed., Table 12.6 and p. 430. */
const LEG_CD = 1.4;
const STUD_CD = 1.17;
const GEAR_INTERFERENCE = 1.2;

/**
 * Interference factor of the tail surfaces, Raymer, 6th ed., page 425. A tail
 * on booms has the corners of an H-tail. An inverted V and leaning tails are
 * taken as a V.
 */
const TAIL_INTERFERENCE: Record<Tail, number> = {
  body: 1.04,
  v: 1.03,
  u: 1.08,
  "inverted-u": 1.08,
  "inverted-v": 1.03,
  leaning: 1.03,
};

/** Mixed laminar (Blasius) + turbulent (Prandtl-Schlichting) flat-plate Cf. */
export function mixedSkinFriction(
  re: number,
  mach: number,
  laminarFraction: number
): number {
  const safeRe = Math.max(re, 1e3);
  const cfLam = 1.328 / Math.sqrt(safeRe);
  const cfTurb =
    0.455 / (Math.log10(safeRe) ** 2.58 * (1 + 0.144 * mach * mach) ** 0.65);
  return laminarFraction * cfLam + (1 - laminarFraction) * cfTurb;
}

/** Raymer 6th ed., Eq. 12.30 lifting-surface form factor. */
export function surfaceFormFactor(
  tc: number,
  maxThicknessX: number,
  mach: number,
  sweepDeg: number
): number {
  const sweepRad = (sweepDeg * Math.PI) / 180;
  const machTerm =
    mach > 0.05 ? 1.34 * mach ** 0.18 * Math.cos(sweepRad) ** 0.28 : 1;
  return (
    (1 + (0.6 / maxThicknessX) * tc + 100 * tc ** 4) * Math.max(1, machTerm)
  );
}

/** Raymer 6th ed., Eq. 12.31 fuselage form factor from fineness ratio f = L/D. */
export function fuselageFormFactor(fineness: number): number {
  const f = Math.max(1.5, fineness);
  return 1 + 60 / f ** 3 + f / 400;
}

function surfaceMidSweepDeg(surface: Surface): number {
  const root = surface.stations[0];
  const tip = surface.stations[surface.stations.length - 1];
  if (tip.y <= 0) return 0;
  const dx = tip.x + 0.3 * tip.chord - (root.x + 0.3 * root.chord);
  return (Math.atan2(dx, tip.y - root.y) * 180) / Math.PI;
}

const EXPOSED_STRIPS = 9;
const MIN_EXPOSED_AREA_M2 = 1e-5;
const MIN_PROTRUSION_MM = 1.5;

/**
 * Compute how much of a confirmed equipment box's Y-Z frontal area extends
 * outside the wing and body cross-sections, using existing geometry helpers.
 */
function measureExposure(
  geometry: ReturnType<typeof geometryOf>,
  part: ReturnType<typeof equipment>[number]
): { exposedFrontalM2: number; maxProtrusionMm: number } {
  if (!part.sizeMm || !geometry.wing || geometry.thickness === null) {
    return { exposedFrontalM2: 0, maxProtrusionMm: 0 };
  }
  const [px, py, pz] = part.point;
  const [, widthMm, heightMm] = part.sizeMm;
  const width = widthMm / 1000;
  const height = heightMm / 1000;
  const zLow = pz - height / 2;
  const zHigh = pz + height / 2;
  const { wing, body, thickness } = geometry;
  const tipY = wing.stations[wing.stations.length - 1].y;
  const heightsAt = sectionHeights(wing.airfoil, thickness, wing.incidenceDeg);

  let exposedArea = 0;
  let maxProtrusionM = 0;
  const stripWidth = width / EXPOSED_STRIPS;

  for (let i = 0; i < EXPOSED_STRIPS; i++) {
    const y = py - width / 2 + (i + 0.5) * stripWidth;
    const absY = Math.abs(y);
    const intervals: [number, number][] = [];

    if (body && px >= body.noseX && px <= body.noseX + body.length) {
      const cut = bodyCutAt(body, px - body.noseX);
      const reach = cutReach(cut, absY);
      if (reach) intervals.push(reach);
    }

    if (absY <= tipY) {
      const { x: edge, chord, z: wingZ } = stationAt(wing.stations, absY);
      const u = chord > 0 ? (px - edge) / chord : -1;
      if (u >= 0 && u <= 1) {
        const [bottom, top] = heightsAt(u);
        intervals.push([wingZ + bottom * chord, wingZ + top * chord]);
      }
    }

    // Clip airframe shelter intervals against [zLow, zHigh] and measure uncovered height.
    const clipped = intervals
      .map(([lo, hi]): [number, number] => [
        Math.max(zLow, lo),
        Math.min(zHigh, hi),
      ])
      .filter(([lo, hi]) => hi > lo)
      .sort((a, b) => a[0] - b[0]);

    let covered = 0;
    let curLo = -Infinity;
    let curHi = -Infinity;
    for (const [lo, hi] of clipped) {
      if (lo > curHi) {
        if (curHi > curLo) covered += curHi - curLo;
        curLo = lo;
        curHi = hi;
      } else {
        curHi = Math.max(curHi, hi);
      }
    }
    if (curHi > curLo) covered += curHi - curLo;

    const uncovered = Math.max(0, height - covered);
    exposedArea += uncovered * stripWidth;

    if (clipped.length === 0) {
      maxProtrusionM = Math.max(maxProtrusionM, height);
    } else {
      const airLo = Math.min(...intervals.map(([lo]) => lo));
      const airHi = Math.max(...intervals.map(([, hi]) => hi));
      maxProtrusionM = Math.max(
        maxProtrusionM,
        Math.max(0, airLo - zLow),
        Math.max(0, zHigh - airHi)
      );
    }
  }

  return {
    exposedFrontalM2: exposedArea,
    maxProtrusionMm: maxProtrusionM * 1000,
  };
}

/**
 * Component parasite drag build-up in SI adapted for fixed-wing and VTOL UAVs
 * (Raymer Ch. 12 & Gundlach Ch. 5). Excludes manned cockpit and piston cooling drag.
 */
export function dragBuildup(
  draft: Draft,
  /** Sizes the landing gear, which is left out without it. */
  result: Evaluation | null = null
): DragBuildup | DragBlocked {
  if (airfoilProblem(draft))
    return {
      status: "blocked",
      step: "airfoil",
      message: "Confirm the wing airfoil to calculate component drag.",
    };
  const geometry = geometryOf(draft);
  if (
    !geometry.wing ||
    geometry.liftingM2 === null ||
    geometry.wettedM2 === null ||
    geometry.thickness === null
  ) {
    return {
      status: "blocked",
      message: "Complete the wing geometry on Design to run the drag build-up.",
    };
  }
  const speed = readNumber(draft, CRUISE_SPEED);
  if (speed.status !== "ok") {
    return {
      status: "blocked",
      message: "Enter cruise airspeed on Sizing to compute Reynolds numbers.",
    };
  }

  const { elevationM, phases } = altitudeProfile(draft);
  const altM = Math.min(
    11000,
    Math.max(
      0,
      (elevationM ?? 0) + Math.max(0, ...phases.map((p) => p.heightM ?? 0))
    )
  );
  const speedMps = speed.value / 3.6;
  const rho = densityKgM3(altM);
  const mu = dynamicViscosityPaS(altM);
  const mach = speedMps / speedOfSoundMps(altM);
  const sRef = geometry.liftingM2;

  const wingLam = numberOrUsual(draft, WING_LAMINAR_SHARE) / 100;
  const bodyLam = numberOrUsual(draft, BODY_LAMINAR_SHARE) / 100;
  const excShare = numberOrUsual(draft, EXCRESCENCE_SHARE) / 100;

  const tc = geometry.thickness;
  const items: DragItem[] = [];

  const addSurface = (surface: Surface, interference: number) => {
    const mac = meanChord(surface.stations).chord;
    const exposed = exposedArea(surface, geometry.body);
    const surfaceTc = surfaceThickness(surface, tc);
    const swet = perimeterOf(surface.airfoil, surfaceTc) * exposed;
    const re = (rho * speedMps * mac) / mu;
    const cf = mixedSkinFriction(re, mach, wingLam);
    const { maxThicknessPosition } = airfoilSection(surface.airfoil);
    const ff = surfaceFormFactor(
      surfaceTc,
      maxThicknessPosition,
      mach,
      surfaceMidSweepDeg(surface)
    );
    const cd0 = (cf * ff * interference * swet) / sRef;
    items.push({
      id: surface.id,
      label: surface.label,
      reynolds: re,
      cf,
      formFactor: ff,
      wettedM2: swet,
      cd0,
      note: `Q = ${interference.toFixed(2)}`,
    });
    return re;
  };

  const wingMacRe = addSurface(geometry.wing, 1.0);
  for (const surface of geometry.surfaces) {
    addSurface(surface, TAIL_INTERFERENCE[tailOf(draft)]);
  }

  if (geometry.body) {
    const { body } = geometry;
    const swet = bodyWettedArea(body);
    const dEq = Math.sqrt(body.width * body.height);
    const fineness = body.length / dEq;
    const re = (rho * speedMps * body.length) / mu;
    const cf = mixedSkinFriction(re, mach, bodyLam);
    const ff = fuselageFormFactor(fineness);
    const cd0 = (cf * ff * 1.0 * swet) / sRef;
    items.push({
      id: "fuselage",
      label: "Fuselage",
      reynolds: re,
      cf,
      formFactor: ff,
      wettedM2: swet,
      cd0,
      note: `f = ${fineness.toFixed(1)}`,
    });
  }

  // Booms and stopped lift propellers in forward cruise.
  const lifted = hasLiftRotors(draft);
  if (hasBooms(draft)) {
    const boom = readBoom(draft);
    const parts = lifted ? equipment(draft, geometry, result) : [];
    const tubes = boomTubes(
      parts.map((part) => ({ ...part, boomMm: part.boomMm ?? 1 })),
      geometry.booms
    );
    if (boom.status === "ok" && tubes.length > 0) {
      const boomLen = tubes.reduce((sum, tube) => sum + lengthOfBoom(tube), 0);
      const d = boom.tube.outerMm / 1000;
      const swet = Math.PI * d * boomLen;
      const re = (rho * speedMps * (boomLen / tubes.length)) / mu;
      const cf = mixedSkinFriction(re, mach, 0.1);
      const ff = fuselageFormFactor(boomLen / tubes.length / d);
      // Add modest frontal drag for boom ends + motor pods (Raymer Table 12.6).
      const podArea = (lifted ? rotorCount(draft) : 0) * (Math.PI * (d * 1.5) ** 2);
      const cd0 = (cf * ff * 1.1 * swet + 0.35 * podArea) / sRef;
      items.push({
        id: "booms",
        label: lifted ? "VTOL booms and pods" : "Tail booms",
        reynolds: re,
        cf,
        formFactor: ff,
        wettedM2: swet,
        cd0,
        note: `${tubes.length} booms${lifted ? `, ${rotorCount(draft)} pods` : ""}`,
      });
    }

    const pairsOfFeet = parts.flatMap(({ gear }) => gear ?? []);
    if (pairsOfFeet.length) {
      const frontalM2 = pairsOfFeet.reduce(
        (sum, pair) => sum + frontArea(pair),
        0
      );
      const studs = pairsOfFeet[0].type === "studs";
      const cdPi = studs ? STUD_CD : LEG_CD;
      items.push({
        id: "landing-gear",
        label: studs ? "Landing studs" : "Landing legs",
        reynolds: null,
        cf: null,
        formFactor: null,
        wettedM2: null,
        cd0: (GEAR_INTERFERENCE * cdPi * frontalM2) / sRef,
        note: `CDπ = ${cdPi}, frontal ${(frontalM2 * 1e4).toFixed(0)} cm², Q = ${GEAR_INTERFERENCE}`,
      });
    }

    const lift = selectedLift(draft);
    if (lift) {
      // Stopped 2-blade lift propellers aligned or cross-flow (~10% solidity, CD ~ 1.1, Gundlach Ch. 5).
      const discArea = Math.PI * (lift.propDiameterMm / 2000) ** 2;
      const bladeFrontal = liftMotors(draft) * discArea * 0.035;
      const cd0 = (1.1 * bladeFrontal) / sRef;
      items.push({
        id: "stopped-rotors",
        label: "Stopped lift propellers",
        reynolds: null,
        cf: null,
        formFactor: null,
        wettedM2: null,
        cd0,
        note: `${liftMotors(draft)}× ${Math.round(lift.propDiameterMm)} mm stopped blades`,
      });
    }
  }

  // Confirmed equipment protruding outside the airframe skin (using existing spatial coordinates).
  const mount = readChoice(draft, MOUNT);
  const env = envelopeMm(draft);
  const allParts = equipment(draft, geometry, result);
  const exposedParts: ExposedEquipmentItem[] = [];
  let payloadHandledByExposed = false;

  for (const part of allParts) {
    if (
      part.provisional ||
      part.invalid ||
      !part.sizeMm ||
      pointMass(part) ||
      part.kind === "gear" ||
      part.kind === "boom" ||
      (part.kind === "lift" && hasBooms(draft))
    ) {
      continue;
    }
    const { exposedFrontalM2, maxProtrusionMm } = measureExposure(
      geometry,
      part
    );
    if (
      exposedFrontalM2 < MIN_EXPOSED_AREA_M2 ||
      maxProtrusionMm < MIN_PROTRUSION_MM
    ) {
      continue;
    }
    const isPayload = part.group === "Payload";
    let cdPi = 0.8; // Unfaired rectangular box (Raymer Table 12.6 / Hoerner)
    let interferenceQ = 1.15;
    if (isPayload && mount && mount !== "internal") {
      cdPi = 0.5;
      interferenceQ = 1.0;
    } else if (part.kind === "motor") {
      cdPi = 0.55; // Cylindrical motor housing protruding into airstream
      interferenceQ = 1.1;
    } else if (part.kind === "gps") {
      cdPi = 0.45; // Low-profile surface-mounted GPS puck
      interferenceQ = 1.1;
    }
    const cd0 = (interferenceQ * cdPi * exposedFrontalM2) / sRef;
    if (isPayload) payloadHandledByExposed = true;
    exposedParts.push({
      id: part.id,
      name: part.name,
      kind: part.kind,
      exposedFrontalCm2: exposedFrontalM2 * 1e4,
      maxProtrusionMm,
      cdPi,
      interferenceQ,
      cd0,
    });
  }

  // Group exposed equipment into readable drag rows while preserving per-part records.
  const exposedPayload = exposedParts.filter(
    (p) => p.kind === "camera" || p.kind === "cargo"
  );
  const exposedBattery = exposedParts.filter((p) => p.kind === "battery");
  const exposedMotors = exposedParts.filter((p) => p.kind === "motor");
  const exposedOther = exposedParts.filter(
    (p) =>
      p.kind !== "camera" &&
      p.kind !== "cargo" &&
      p.kind !== "battery" &&
      p.kind !== "motor"
  );

  const pushExposedGroup = (
    id: string,
    label: string,
    group: ExposedEquipmentItem[]
  ) => {
    if (!group.length) return;
    const frontalCm2 = group.reduce((s, p) => s + p.exposedFrontalCm2, 0);
    const maxProt = Math.max(...group.map((p) => p.maxProtrusionMm));
    const cd0 = group.reduce((s, p) => s + p.cd0, 0);
    const avgCdPi = group[0].cdPi;
    const avgQ = group[0].interferenceQ;
    items.push({
      id,
      label,
      reynolds: null,
      cf: null,
      formFactor: null,
      wettedM2: null,
      cd0,
      note: `Exposed frontal ${frontalCm2.toFixed(1)} cm², extends ${Math.round(maxProt)} mm outside skin (CDπ = ${avgCdPi.toFixed(2)}, Q = ${avgQ.toFixed(2)})`,
    });
  };

  pushExposedGroup(
    mount && mount !== "internal" ? "external-payload" : "exposed-payload",
    mount && mount !== "internal"
      ? "External payload"
      : "Exposed payload (protruding)",
    exposedPayload
  );
  pushExposedGroup(
    "exposed-battery",
    "Exposed battery (protruding)",
    exposedBattery
  );
  pushExposedGroup(
    "exposed-motors",
    exposedMotors.length > 1 ? "Exposed motors" : "Exposed motor",
    exposedMotors
  );
  pushExposedGroup(
    "exposed-avionics",
    "Exposed avionics and sensors",
    exposedOther
  );

  // Fallback external payload drag when mount is external but coordinates are not yet confirmed.
  if (
    !payloadHandledByExposed &&
    payloadPlan(draft).carriesLoad &&
    mount &&
    mount !== "internal" &&
    env
  ) {
    const frontalM2 = (env[1] / 1000) * (env[2] / 1000);
    const cdPi = 0.5; // Semi-faired external camera/gimbal turret (Raymer Table 12.6)
    items.push({
      id: "external-payload",
      label: "External payload",
      reynolds: null,
      cf: null,
      formFactor: null,
      wettedM2: null,
      cd0: (cdPi * frontalM2) / sRef,
      note: `CDπ = ${cdPi}, frontal ${(frontalM2 * 1e4).toFixed(0)} cm²`,
    });
  }

  // Fixed landing gear drag for runway-launched UAVs (Raymer Table 12.6).
  if (readChoice(draft, LAUNCH) === "wheels") {
    const gearCd0 = 0.004;
    items.push({
      id: "landing-gear",
      label: "Fixed landing gear",
      reynolds: null,
      cf: null,
      formFactor: null,
      wettedM2: null,
      cd0: gearCd0,
      note: "Typical fixed UAV tricycle allowance",
    });
  }

  const exposedEquipmentCd0 = exposedParts.reduce((s, p) => s + p.cd0, 0);
  const subtotalCd0 = items.reduce((sum, item) => sum + item.cd0, 0);
  const excrescenceCd0 = subtotalCd0 * excShare;
  const totalCd0 = subtotalCd0 + excrescenceCd0;
  const equivalentCfe = (totalCd0 * sRef) / geometry.wettedM2;
  const entered = readNumber(draft, FRICTION);

  return {
    status: "ok",
    items,
    exposedParts,
    exposedEquipmentCd0,
    subtotalCd0,
    excrescenceCd0,
    totalCd0,
    equivalentCfe,
    enteredCfe: entered.status === "ok" ? entered.value : null,
    cruiseMach: mach,
    wingMacRe,
    altitudeM: altM,
    wingAreaM2: sRef,
    wettedM2: geometry.wettedM2,
  };
}
