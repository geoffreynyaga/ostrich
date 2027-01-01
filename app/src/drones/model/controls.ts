import { analyzeAerodynamicsLab } from "../../compute/aerodynamicsLab";
import { GRAVITY_MPS2, SEA_LEVEL_DENSITY_KG_M3 } from "../../domain/constants";
import { tauAtChordRatio } from "../../domain/controlEffectiveness";
import { aileronSpan, elevatorReach } from "./aileronSpan";
import { selectedAirfoil } from "./airfoil";
import { altitudeProfile } from "./altitudeFields";
import { surfacesOf } from "./balanceLimits";
import {
  AILERON_CHORD_PCT,
  AILERON_MAX_DEFLECTION,
  ELEVATOR_CHORD_PCT,
  numOr,
} from "./controlFields";
import { foreplaneOf, geometryOf, workingAreas } from "./designFields";
import { densityKgM3 } from "./energy";
import { balance, equipment } from "./equipment";
import { evaluate } from "./evaluate";
import { numberOrUsual, readChoice } from "./fields";
import { LAUNCH } from "./launchFields";
import { LAYOUT } from "./layoutFields";
import { meanChord } from "./geometry";
import { rudderCheck, type RudderCheck } from "./rudder";
import { isWing } from "./section";
import { CRUISE_SPEED } from "./sizingFields";
import type { Draft } from "./study";
import { sectionAt, solveLattice } from "./vortexLattice";

/** Plain-flap effectiveness tau(c_f / c) fitted to Sadraey Fig. 12.12. */
export function flapEffectiveness(chordRatio: number): number {
  const r = Math.min(1, Math.max(0.05, chordRatio));
  return Math.min(1, 1.12 * Math.sqrt(r) - 0.12 * r);
}

export interface ControlAnalysis {
  status: "ok";
  layout: string;
  innerPct: number;
  outerPct: number;
  aileronChordPct: number;
  elevatorChordPct: number;
  rollDerivativeClDa: number;
  steadyRollRateDegS: number;
  timeTo45DegS: number;
  rollTargetMet: boolean;
  neutralPointMm: number;
  cgLaunchMm: number | null;
  cgLandingMm: number | null;
  cgLateralLaunchMm: number | null;
  cgLateralLandingMm: number | null;
  /** Peak lateral CG offset as a percentage of wing half-span. */
  cgLateralHalfSpanPct: number | null;
  staticMarginLaunchPct: number | null;
  staticMarginLandingPct: number | null;
  horizontalTailVolume: number | null;
  verticalTailVolume: number | null;
  trimSurface: "elevator" | "foreplane" | "front-wing" | "elevon" | null;
  cruiseTrimDeflectionDeg: number | null;
  /** Angle of attack required at cruise trim (computed for tailless VLM trim). */
  trimAlphaDeg: number | null;
  /** Recommended maximum cruise trim deflection magnitude in degrees. */
  trimLimitDeg: number;
  /** Remaining elevon travel after cruise trim for roll/pitch maneuvers, degrees. */
  elevonRollAuthorityRemainingDeg: number | null;
  trimWithinLimits: boolean | null;
  /** VTOL transition pitch/yaw authority requires dynamic simulation beyond static cruise trim. */
  transitionTrimStatus: "not-applicable" | "not-modelled";
  rudder: RudderCheck;
  /** The trim is held back until the airfoil is confirmed. */
  trimNeedsAirfoil: boolean;
  notes: string[];
}

export interface ControlsBlocked {
  status: "blocked";
  message: string;
}

/**
 * SI fixed-wing UAV control-surface sizing and longitudinal trim check
 * (Sadraey Ch. 12; Gundlach §4; Keane §4.9).
 */
export function controlAnalysis(
  draft: Draft
): ControlAnalysis | ControlsBlocked {
  const geometry = geometryOf(draft);
  if (
    !geometry.wing ||
    geometry.areaM2 === null ||
    geometry.spanM === null ||
    geometry.aspectRatio === null ||
    !geometry.mac
  ) {
    return {
      status: "blocked",
      message: "Complete the wing geometry on Design to size control surfaces.",
    };
  }
  const ev = evaluate(draft);
  if (ev.status !== "ok") {
    return {
      status: "blocked",
      message:
        "Complete Sizing, Energy, and Evidence to evaluate roll and trim.",
    };
  }

  const layout = readChoice(draft, LAYOUT) || "conventional";
  const { wing } = geometry;
  const s = geometry.areaM2;
  const b = geometry.spanM;
  const mac = geometry.mac.chord;
  const rootC = wing.stations[0].chord;
  const tipC = wing.stations[wing.stations.length - 1].chord;
  const taper = tipC / rootC;

  const vlm = solveLattice(geometry, 16, 4);
  const areaOf = (surf: typeof wing) => {
    let a = 0;
    for (let i = 1; i < surf.stations.length; i++) {
      const p0 = surf.stations[i - 1];
      const p1 = surf.stations[i];
      a += 0.5 * (p0.chord + p1.chord) * (p1.y - p0.y);
    }
    return surf.vertical ? a : 2 * a;
  };
  const clAlpha =
    vlm?.liftSlope ??
    (2 * Math.PI * geometry.aspectRatio) /
      (2 + Math.sqrt(geometry.aspectRatio ** 2 + 4));
  const neutralPointM = vlm?.neutralX ?? geometry.mac.x + 0.25 * mac;

  // Aileron / elevon roll sizing (Sadraey §12.3)
  const partsLaunch = equipment(draft, geometry, ev, false);
  const [innerPct, outerPct] = aileronSpan(draft, geometry, partsLaunch);
  const aileronChordPct = numberOrUsual(draft, AILERON_CHORD_PCT);
  const maxDeflDeg = numberOrUsual(draft, AILERON_MAX_DEFLECTION);
  const tauA = flapEffectiveness(aileronChordPct / 100);

  const yIn = (innerPct / 100) * (b / 2);
  const yOut = (outerPct / 100) * (b / 2);
  const stationInt = (y: number) =>
    0.5 * y * y + ((2 / 3) * (taper - 1) * y ** 3) / b;
  const clDa =
    ((2 * clAlpha * tauA * rootC) / (s * b)) *
    (stationInt(yOut) - stationInt(yIn));

  const vApproach = (ev.stallKmh * 1.2) / 3.6;
  const clMaxRoll = (clDa * maxDeflDeg * Math.PI) / 180;
  const rollMomentNm =
    0.5 * SEA_LEVEL_DENSITY_KG_M3 * vApproach ** 2 * s * b * clMaxRoll;

  // Approximate roll damping Cl_p (Sadraey §12.3 / Raymer)
  // A front wing resists the roll too, by its area and its span squared.
  const frontWing = geometry.surfaces.find(isWing);
  const damping = frontWing
    ? 1 +
      (areaOf(frontWing) / s) *
        ((2 * frontWing.stations[frontWing.stations.length - 1].y) / b) ** 2
    : 1;
  const clp = damping * (clAlpha / 12) * ((1 + 3 * taper) / (1 + taper));
  const steadyRollRateRadS = (2 * vApproach * clMaxRoll) / (b * clp);
  const steadyRollRateDegS = (steadyRollRateRadS * 180) / Math.PI;

  // Roll inertia I_xx = m (b * R_x)^2 / 4 with Raymer UAV typical R_x ≈ 0.25
  const ixx = (ev.takeoffKg * (b * 0.25) ** 2) / 4;
  const tauRoll =
    rollMomentNm > 0 ? (ixx * steadyRollRateRadS) / rollMomentNm : 0;
  const bank45Rad = Math.PI / 4;
  const timeTo45DegS =
    steadyRollRateRadS > 0
      ? bank45Rad / steadyRollRateRadS + tauRoll
      : Infinity;
  const rollTargetMet = timeTo45DegS <= 1.5;

  // Empennage volumes (Keane §4.9 / Raymer §6.5)
  const hTail = geometry.surfaces.find((surf) => !surf.vertical);
  const wingAcX = geometry.mac.x + 0.25 * mac;

  const surfaceAcX = (surf: typeof wing) =>
    surf.stations[0].x + 0.25 * surf.stations[0].chord;

  const volume = (works: "level" | "upright", over: number) =>
    geometry.surfaces.reduce(
      (sum, surf) =>
        sum +
        (workingAreas(surf)[works] * Math.abs(surfaceAcX(surf) - wingAcX)) /
          (s * over),
      0
    ) || null;
  const horizontalTailVolume = volume("level", mac);
  const verticalTailVolume = volume("upright", b);

  // Longitudinal & lateral CG and static margin from Equipment
  const partsLanding = equipment(draft, geometry, ev, true);
  const cgLaunch = balance(partsLaunch);
  const cgLanding = balance(partsLanding);
  const cgLaunchMm = cgLaunch ? cgLaunch[0] * 1000 : null;
  const cgLandingMm = cgLanding ? cgLanding[0] * 1000 : null;
  const cgLateralLaunchMm = cgLaunch ? cgLaunch[1] * 1000 : null;
  const cgLateralLandingMm = cgLanding ? cgLanding[1] * 1000 : null;
  const cgLateralHalfSpanPct =
    cgLateralLaunchMm !== null || cgLateralLandingMm !== null
      ? (Math.max(
          Math.abs(cgLateralLaunchMm ?? 0),
          Math.abs(cgLateralLandingMm ?? 0)
        ) /
          (b * 500)) *
        100
      : null;
  const staticMarginLaunchPct = cgLaunch
    ? ((neutralPointM - cgLaunch[0]) / mac) * 100
    : null;
  const staticMarginLandingPct = cgLanding
    ? ((neutralPointM - cgLanding[0]) / mac) * 100
    : null;

  // Pitch trim estimate at cruise altitude (Sadraey §12.4 for tailed, VLM elevon balance for tailless)
  const elevatorChordPct = numberOrUsual(draft, ELEVATOR_CHORD_PCT);
  const airfoil = selectedAirfoil(draft);
  const cm0 = airfoil.isConfirmed
    ? airfoil.section!.theory.momentCoefficientQuarterChord
    : null;
  const vCruise = numOr(draft, CRUISE_SPEED, 72) / 3.6;
  const { elevationM, phases } = altitudeProfile(draft);
  const cruiseAltM = Math.min(
    11000,
    Math.max(
      0,
      (elevationM ?? 0) + Math.max(0, ...phases.map((p) => p.heightM ?? 0))
    )
  );
  const rhoCruise = densityKgM3(cruiseAltM);
  const clCruise =
    (ev.takeoffKg * GRAVITY_MPS2) /
    (0.5 * rhoCruise * vCruise * vCruise * (geometry.liftingM2 ?? s));

  let trimSurface: ControlAnalysis["trimSurface"] = null;
  let cruiseTrimDeflectionDeg: number | null = null;
  let trimAlphaDeg: number | null = null;
  let trimLimitDeg = hTail ? 15 : 10;
  let elevonRollAuthorityRemainingDeg: number | null = null;
  let trimWithinLimits: boolean | null = null;

  if (
    hTail &&
    horizontalTailVolume &&
    staticMarginLaunchPct !== null &&
    cm0 !== null
  ) {
    trimSurface = foreplaneOf([hTail])
      ? isWing(hTail)
        ? "front-wing"
        : "foreplane"
      : "elevator";
    const tauE = flapEffectiveness(elevatorChordPct / 100);
    const tailAr =
      (2 * hTail.stations[hTail.stations.length - 1].y) ** 2 /
      Math.max(1e-4, areaOf(hTail));
    const clAlphaTail =
      (2 * Math.PI * tailAr) / (2 + Math.sqrt(tailAr ** 2 + 4));
    // At a fixed lift, more lift on a surface ahead acts about the neutral point.
    const volume = foreplaneOf([hTail])
      ? (areaOf(hTail) * (surfaceAcX(hTail) - neutralPointM)) / (s * mac)
      : horizontalTailVolume;
    const cmDeltaE =
      -clAlphaTail * 0.9 * volume * tauE * elevatorReach(draft, hTail, partsLaunch);
    const sm = staticMarginLaunchPct / 100;
    const cambered = frontWing
      ? 1 + (areaOf(frontWing) * meanChord(frontWing.stations).chord) / (s * mac)
      : 1;
    const incidence = ((hTail.incidenceDeg ?? 0) * Math.PI) / 180;
    const cmReq =
      cambered * cm0 - clCruise * sm - clAlphaTail * 0.9 * volume * incidence;
    const deflRad = -cmReq / cmDeltaE;
    cruiseTrimDeflectionDeg = (deflRad * 180) / Math.PI;
    trimWithinLimits = Math.abs(cruiseTrimDeflectionDeg) <= trimLimitDeg;
  } else if (
    !hTail &&
    cgLaunch !== null &&
    cm0 !== null &&
    airfoil.section &&
    outerPct > innerPct
  ) {
    // Tailless / flying-wing elevon pitch trim via VLM + section pitching moment (consistent with balanceLimits).
    trimSurface = "elevon";
    const chordRatio = aileronChordPct / 100;
    const tau = tauAtChordRatio(chordRatio) ?? tauA;
    const surfaces = surfacesOf(
      geometry,
      airfoil.section.theory.zeroLiftAlphaDeg
    );
    const runFlow = (spanFraction: number) =>
      analyzeAerodynamicsLab({
        surfaces,
        referenceAreaM2: geometry.liftingM2 ?? s,
        referenceSpanM: b,
        referenceMacM: mac,
        airspeedMps: vCruise,
        altitudeM: cruiseAltM,
        alphaDeg: 0,
        twistDeg: 0,
        zeroLiftAlphaDeg: airfoil.section!.theory.zeroLiftAlphaDeg,
        cgX: cgLaunch[0],
        cgZ: cgLaunch[2],
        controlSurface: { surfaceId: surfaces[0].id, spanFraction },
      }).baseline;

    const outerFlow = runFlow(outerPct / 100);
    const innerFlow = runFlow(innerPct / 100);
    const clCtrl =
      (outerFlow.stability.clControl ?? 0) -
      (innerFlow.stability.clControl ?? 0);
    let cmCtrl =
      (outerFlow.stability.cmControl ?? 0) -
      (innerFlow.stability.cmControl ?? 0);
    const tipY = wing.stations[wing.stations.length - 1].y;
    const elevonChordM = sectionAt(
      wing,
      (tipY * (innerPct + outerPct)) / 200
    ).chord;
    // Flap lift acts at 0.5 - 0.25*cf/c rather than 0.25c (Raymer Fig. 16.9).
    cmCtrl -= clCtrl * 0.25 * (1 - chordRatio) * (elevonChordM / mac);

    const clDe = clCtrl * tau;
    const cmDe = cmCtrl * tau;
    const sectionMoment =
      (cm0 *
        2 *
        outerFlow.strips
          .filter(({ surfaceId }) => isWing({ id: surfaceId }))
          .reduce((sum, { chord, width }) => sum + chord ** 2 * width, 0)) /
      (outerFlow.referenceAreaM2 * outerFlow.referenceMacM);

    const cl0 = outerFlow.cl;
    const cm0Tot = outerFlow.stability.cm + sectionMoment;
    const clA = outerFlow.stability.clAlpha;
    const cmA = outerFlow.stability.cmAlpha;
    const det = clA * cmDe - clDe * cmA;
    if (Math.abs(det) > 1e-8) {
      const alphaRad = ((clCruise - cl0) * cmDe - clDe * -cm0Tot) / det;
      const deRad = (clA * -cm0Tot - (clCruise - cl0) * cmA) / det;
      trimAlphaDeg = (alphaRad * 180) / Math.PI;
      cruiseTrimDeflectionDeg = (deRad * 180) / Math.PI;
      elevonRollAuthorityRemainingDeg =
        maxDeflDeg - Math.abs(cruiseTrimDeflectionDeg);
      trimLimitDeg = Math.min(10, maxDeflDeg * 0.5);
      trimWithinLimits =
        Math.abs(cruiseTrimDeflectionDeg) <= trimLimitDeg &&
        elevonRollAuthorityRemainingDeg >= 10;
    }
  }

  const isVtol = readChoice(draft, LAUNCH) === "vtol";
  const transitionTrimStatus: ControlAnalysis["transitionTrimStatus"] = isVtol
    ? "not-modelled"
    : "not-applicable";

  const notes: string[] = [];
  if (staticMarginLaunchPct !== null && staticMarginLaunchPct < 5) {
    notes.push(
      `Launch static margin (${staticMarginLaunchPct.toFixed(1)}% MAC) is below the 5–15% typical UAV range (Gundlach §4).`
    );
  }
  if (cgLateralHalfSpanPct !== null && cgLateralHalfSpanPct > 1) {
    notes.push(
      `Lateral CG offset (${Math.max(Math.abs(cgLateralLaunchMm ?? 0), Math.abs(cgLateralLandingMm ?? 0)).toFixed(1)} mm, ${cgLateralHalfSpanPct.toFixed(1)}% of half-span) requires continuous roll trim.`
    );
  }
  if (
    horizontalTailVolume !== null &&
    layout === "conventional" &&
    horizontalTailVolume < 0.35
  ) {
    notes.push(
      `Horizontal tail volume (${horizontalTailVolume.toFixed(2)}) is below the 0.40–0.60 range typical for conventional UAVs (Keane Ch. 4).`
    );
  }
  if (verticalTailVolume !== null && verticalTailVolume < 0.025) {
    notes.push(
      `Vertical tail volume (${verticalTailVolume.toFixed(3)}) is below the 0.03–0.05 range typical for fixed-wing UAVs (Keane §4.9).`
    );
  }
  if (!hTail) {
    if (cruiseTrimDeflectionDeg !== null) {
      notes.push(
        `Tailless elevon cruise trim requires ${cruiseTrimDeflectionDeg.toFixed(1)}° deflection (negative = trailing edge up / reflex), leaving ${elevonRollAuthorityRemainingDeg?.toFixed(1) ?? "0"}° for roll and pitch maneuvering.`
      );
    } else {
      notes.push(
        "Tailless layout: pitch trim relies on wing reflex (e.g. NACA 23112) and elevon deflection. Confirm equipment CG and airfoil to solve cruise trim."
      );
    }
  }
  if (isVtol) {
    notes.push(
      "Cruise trim and static margin do not establish VTOL hover-to-cruise or reverse transition pitch control authority."
    );
  }

  return {
    status: "ok",
    layout,
    innerPct,
    outerPct,
    aileronChordPct,
    elevatorChordPct,
    rollDerivativeClDa: clDa,
    steadyRollRateDegS,
    timeTo45DegS,
    rollTargetMet,
    neutralPointMm: neutralPointM * 1000,
    cgLaunchMm,
    cgLandingMm,
    cgLateralLaunchMm,
    cgLateralLandingMm,
    cgLateralHalfSpanPct,
    staticMarginLaunchPct,
    staticMarginLandingPct,
    horizontalTailVolume,
    verticalTailVolume,
    trimSurface,
    cruiseTrimDeflectionDeg,
    trimAlphaDeg,
    trimLimitDeg,
    elevonRollAuthorityRemainingDeg,
    trimWithinLimits,
    transitionTrimStatus,
    rudder: rudderCheck(
      draft,
      geometry,
      ev.stallKmh / 3.6,
      cgLanding ? cgLanding[0] : null
    ),
    trimNeedsAirfoil: cm0 === null,
    notes,
  };
}
