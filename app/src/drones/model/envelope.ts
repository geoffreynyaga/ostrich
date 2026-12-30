import { z } from "zod";

import { GRAVITY_MPS2, SEA_LEVEL_DENSITY_KG_M3 } from "../../domain/constants";
import { geometryOf } from "./designFields";
import { evaluate } from "./evaluate";
import { MAX_LIFT } from "./evidenceFields";
import { numberOrUsual, readNumber, type NumberField } from "./fields";
import { CRUISE_SPEED } from "./sizingFields";
import type { Draft } from "./study";
import { solveLattice } from "./vortexLattice";

export const ENV_LIMIT_G: NumberField = {
  id: "envLimitG",
  kind: "number",
  step: "envelope",
  label: "Positive manoeuvre limit",
  unit: "g",
  optional: true,
  schema: z.number().min(1, "Level flight is 1 g."),
  hint: "Maximum positive manoeuvre load factor.",
  typical: "3.8 to 4.4 g for small fixed-wing UAVs",
  range: [3.8, 4.4],
  cite: "Keane et al., §11.3; 14 CFR §23.337",
};

export const ENV_NEG_G: NumberField = {
  id: "envNegG",
  kind: "number",
  step: "envelope",
  label: "Negative manoeuvre limit",
  unit: "g",
  optional: true,
  schema: z.number().lt(0, "Enter a negative load factor."),
  hint: "Maximum negative manoeuvre load factor.",
  typical: "−1.5 to −2.0 g",
  range: [-2, -1.5],
  cite: "14 CFR §23.337(b)",
};

export const ENV_DIVE_RATIO: NumberField = {
  id: "envDiveRatio",
  kind: "number",
  step: "envelope",
  label: "Dive speed ratio VD / VC",
  unit: "",
  optional: true,
  schema: z.number().min(1.1, "Dive speed must exceed cruise speed by at least 10%."),
  hint: "Ratio of design dive speed to cruise speed. FAR 23 uses 1.40.",
  typical: "1.25 to 1.40",
  range: [1.25, 1.4],
  cite: "Raymer, Aircraft Design, 6th ed., §14.3; 14 CFR §23.335",
};

export const ENV_GUST_VC: NumberField = {
  id: "envGustVc",
  kind: "number",
  step: "envelope",
  label: "Cruise gust speed Ude",
  unit: "m/s",
  optional: true,
  schema: z.number().nonnegative("Enter 0 or more."),
  hint: "Derived sharp-edged vertical gust velocity at cruise speed VC. FAR 23.333 sets 15.24 m/s, or 50 ft/s.",
  typical: "10 to 15.24 m/s",
  range: [10, 15.24],
  start: "15.24",
  cite: "Raymer, 6th ed., §14.3; 14 CFR §23.333 & §23.341",
};

export const ENV_GUST_VD: NumberField = {
  id: "envGustVd",
  kind: "number",
  step: "envelope",
  label: "Dive gust speed Ude",
  unit: "m/s",
  optional: true,
  schema: z.number().nonnegative("Enter 0 or more."),
  hint: "Derived vertical gust velocity at dive speed VD. FAR 23.333 sets 7.62 m/s, or 25 ft/s.",
  typical: "5 to 7.62 m/s",
  range: [5, 7.62],
  start: "7.62",
  cite: "Raymer, 6th ed., §14.3; 14 CFR §23.333 & §23.341",
};

export const ENVELOPE_FIELDS = [
  ENV_LIMIT_G,
  ENV_NEG_G,
  ENV_DIVE_RATIO,
  ENV_GUST_VC,
  ENV_GUST_VD,
];

export interface VnPoint {
  speedKmh: number;
  upperN: number;
  lowerN: number;
}

export interface FlightEnvelope {
  status: "ok";
  massKg: number;
  wingLoadingKgM2: number;
  liftSlopePerRad: number;
  massRatioMu: number;
  gustAlleviationKg: number;
  vsKmh: number;
  vsNegKmh: number;
  vaKmh: number;
  vcKmh: number;
  vdKmh: number;
  nLimitPos: number;
  nLimitNeg: number;
  nGustVcPos: number;
  nGustVcNeg: number;
  nGustVdPos: number;
  nGustVdNeg: number;
  governingLimitG: number;
  ultimateLoadFactor: number;
  gustGoverns: boolean;
  manoeuvreCurve: VnPoint[];
  warnings: string[];
}

export interface EnvelopeBlocked {
  status: "blocked";
  message: string;
}

const numOr = (draft: Draft, field: NumberField, fallback: number) => {
  const r = readNumber(draft, field);
  return r.status === "ok" ? r.value : fallback;
};

/**
 * SI manoeuvre and Pratt-gust V–n flight envelope (Raymer §14.3, FAR 23.333–341).
 * Uses VLM lift slope when available and design-derived airspeed bounds [0, VD].
 */
export function flightEnvelope(draft: Draft): FlightEnvelope | EnvelopeBlocked {
  const geometry = geometryOf(draft);
  if (
    !geometry.wing ||
    geometry.liftingM2 === null ||
    geometry.aspectRatio === null ||
    !geometry.mac
  ) {
    return {
      status: "blocked",
      message: "Complete the wing geometry on Design to compute the V–n envelope.",
    };
  }
  const ev = evaluate(draft);
  if (ev.status !== "ok") {
    return {
      status: "blocked",
      message:
        "Complete Sizing, Energy, and Evidence so takeoff mass and CL max are known.",
    };
  }

  const massKg = ev.takeoffKg;
  const s = geometry.liftingM2;
  const mac = geometry.mac.chord;
  const ws = massKg / s;
  const clMax = numOr(draft, MAX_LIFT, 1.2);
  const clMaxNeg = -0.75 * clMax;
  const vcKmh = numOr(draft, CRUISE_SPEED, 72);
  const vcMps = vcKmh / 3.6;

  const nLimitPos = numberOrUsual(draft, ENV_LIMIT_G);
  const nLimitNeg = numberOrUsual(draft, ENV_NEG_G);
  const diveRatio = numberOrUsual(draft, ENV_DIVE_RATIO);
  const vdMps = vcMps * diveRatio;
  const vdKmh = vdMps * 3.6;
  const uVc = numberOrUsual(draft, ENV_GUST_VC);
  const uVd = numberOrUsual(draft, ENV_GUST_VD);

  const rho0 = SEA_LEVEL_DENSITY_KG_M3;
  const ar = geometry.aspectRatio;
  const vlm = solveLattice(geometry, 12, 4);
  const liftSlope =
    vlm?.liftSlope ?? (2 * Math.PI * ar) / (2 + Math.sqrt(ar * ar + 4));

  const weightN = massKg * GRAVITY_MPS2;
  const kPos = (0.5 * rho0 * s * clMax) / weightN;
  const kNeg = (0.5 * rho0 * s * clMaxNeg) / weightN;

  const vsMps = Math.sqrt(1 / kPos);
  const vsNegMps = Math.sqrt(-1 / kNeg);
  const vaMps = Math.sqrt(nLimitPos / kPos);

  // Pratt gust alleviation factor (Raymer §14.3, FAR 23.341)
  const massRatioMu = (2 * ws) / (rho0 * mac * liftSlope);
  const gustAlleviationKg = (0.88 * massRatioMu) / (5.3 + massRatioMu);
  const deltaN = (vMps: number, uMps: number) =>
    (gustAlleviationKg * uMps * vMps * liftSlope * rho0) / (2 * ws * GRAVITY_MPS2);

  const dVc = deltaN(vcMps, uVc);
  const dVd = deltaN(vdMps, uVd);
  const nGustVcPos = 1 + dVc;
  const nGustVcNeg = 1 - dVc;
  const nGustVdPos = 1 + dVd;
  const nGustVdNeg = 1 - dVd;

  const governingLimitG = Math.max(nLimitPos, nGustVcPos, nGustVdPos);
  const ultimateLoadFactor = 1.5 * governingLimitG;
  const gustGoverns = Math.max(nGustVcPos, nGustVdPos) > nLimitPos;

  const count = 41;
  const manoeuvreCurve: VnPoint[] = Array.from({ length: count }, (_, i) => {
    const vMps = (vdMps * i) / (count - 1);
    return {
      speedKmh: vMps * 3.6,
      upperN: Math.min(kPos * vMps * vMps, nLimitPos),
      lowerN: Math.max(kNeg * vMps * vMps, nLimitNeg),
    };
  });

  const warnings: string[] = [];
  if (vaMps > vdMps) {
    warnings.push(
      `Manoeuvring speed VA (${Math.round(vaMps * 3.6)} km/h) exceeds dive speed VD (${Math.round(vdKmh)} km/h).`
    );
  }
  if (gustGoverns) {
    warnings.push(
      `Gust loads (${governingLimitG.toFixed(2)} g) exceed the ${nLimitPos.toFixed(1)} g manoeuvre limit. This is typical at a low wing loading, here ${ws.toFixed(1)} kg/m².`
    );
  }

  return {
    status: "ok",
    massKg,
    wingLoadingKgM2: ws,
    liftSlopePerRad: liftSlope,
    massRatioMu,
    gustAlleviationKg,
    vsKmh: vsMps * 3.6,
    vsNegKmh: vsNegMps * 3.6,
    vaKmh: vaMps * 3.6,
    vcKmh,
    vdKmh,
    nLimitPos,
    nLimitNeg,
    nGustVcPos,
    nGustVcNeg,
    nGustVdPos,
    nGustVdNeg,
    governingLimitG,
    ultimateLoadFactor,
    gustGoverns,
    manoeuvreCurve,
    warnings,
  };
}
