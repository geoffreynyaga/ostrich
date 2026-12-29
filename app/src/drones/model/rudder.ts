import { SEA_LEVEL_DENSITY_KG_M3 } from "../../domain/constants";
import { tauAtChordRatio } from "../../domain/controlEffectiveness";
import { crosswindBalance, yawDerivatives } from "../../domain/crosswind";
import { polhamusLiftSlopePerRad } from "../../domain/liftSlope";
import { CROSSWIND, noRudder } from "./controlFields";
import { controlSurfaces } from "./controlSurfaces";
import type { Body, Geometry } from "./designFields";
import { readNumber } from "./fields";
import { bodyCutAt, bodyCuts, meanChord, sideArea } from "./geometry";
import type { Draft } from "./study";

/** Approach over stall speed in the crosswind case, Sadraey p. 694. */
const APPROACH_MARGIN = 1.1;
/** K_f1, usually 0.65 to 0.85, Sadraey p. 322. */
const YAW_INTERFERENCE = 0.75;
/** K_f2, usually 1.3 to 1.4, Sadraey p. 697. */
const SIDE_FORCE_INTERFERENCE = 1.35;
/** Side drag of a rounded body, usually 0.5 to 0.8, Sadraey p. 696. 0.6 is from Example 12.6, p. 741. */
const SIDE_DRAG = 0.6;
/** Dynamic pressure ratio at the fin and no sidewash, Sadraey Example 12.6, p. 742. */
const FIN_EFFICIENCY = 0.96;
const SIDEWASH_SLOPE = 0;

const DEGREES = 180 / Math.PI;

export type RudderCheck =
  | { status: "none" | "unavailable"; message: string }
  | {
      status: "ok";
      crosswindKmh: number;
      approachKmh: number;
      rudderDeg: number;
      crabDeg: number;
      maxDeg: number;
      holds: boolean;
    };

/** Side area of the body and the distance of its centre behind the datum. */
function bodySideArea(body: Body) {
  const cuts = bodyCuts(body, 120).map((along) => ({
    x: body.noseX + along,
    height: bodyCutAt(body, along).height,
  }));
  let area = 0;
  let moment = 0;
  for (let i = 1; i < cuts.length; i += 1) {
    const [a, b] = [cuts[i - 1], cuts[i]];
    const strip = ((a.height + b.height) / 2) * (b.x - a.x);
    area += strip;
    moment += (strip * (a.x + b.x)) / 2;
  }
  return { area, moment };
}

/**
 * The rudder and the crab angle that keep the aircraft straight on a crosswind
 * landing. `stallMps` is at takeoff mass and `cgX` is the landing balance.
 */
export function rudderCheck(
  draft: Draft,
  geometry: Geometry,
  stallMps: number,
  cgX: number | null
): RudderCheck {
  const none = noRudder(draft);
  if (none) return { status: "none", message: none };
  const unavailable = (message: string): RudderCheck => ({
    status: "unavailable",
    message,
  });
  const rudder = controlSurfaces(draft, geometry, []).find(
    ({ id }) => id === "rudder"
  );
  const { body, areaM2, spanM } = geometry;
  if (!rudder || !body || !areaM2 || !spanM)
    return unavailable("Needs the fin and body dimensions from Design.");
  const wind = readNumber(draft, CROSSWIND);
  if (wind.status !== "ok")
    return unavailable("Enter the crosswind at landing to check the rudder.");
  if (cgX === null)
    return unavailable("Confirm positions on Equipment to check the rudder.");
  const tau = tauAtChordRatio(rudder.chordPct / 100);
  if (tau === null)
    return unavailable("No published effectiveness for this rudder chord.");

  const { stations } = rudder.on;
  const [root, tip] = [stations[0], stations[stations.length - 1]];
  const oneFin = sideArea(stations);
  const finArea = (rudder.on.pairY ? 2 : 1) * oneFin;
  const finMac = meanChord(stations);
  const finArmM = finMac.x + finMac.chord / 4 - cgX;
  if (finArmM <= 0)
    return unavailable("The fin is ahead of the centre of gravity.");

  const side = bodySideArea(body);
  const sideAreaM2 = side.area + finArea;
  const sideCentreX =
    (side.moment + finArea * (finMac.x + finMac.chord / 2)) / sideAreaM2;
  const windMps = wind.value / 3.6;
  const approachMps = APPROACH_MARGIN * stallMps;
  const pressure = SEA_LEVEL_DENSITY_KG_M3 / 2;
  const { crabRad, rudderRad } = crosswindBalance({
    ...yawDerivatives({
      finLiftSlopePerRad: polhamusLiftSlopePerRad({
        aspectRatio: tip.y ** 2 / oneFin,
        sweepHalfChordDeg:
          Math.atan((tip.x + tip.chord / 2 - root.x - root.chord / 2) / tip.y) *
          DEGREES,
        prandtlGlauert: 1,
        sectionSlopeRatio: 1,
      }),
      finAreaM2: finArea,
      finArmM,
      finEfficiency: FIN_EFFICIENCY,
      sidewashSlope: SIDEWASH_SLOPE,
      tau,
      spanFraction: (rudder.ends[1] - rudder.ends[0]) / tip.y,
      yawInterference: YAW_INTERFERENCE,
      sideForceInterference: SIDE_FORCE_INTERFERENCE,
      wingAreaM2: areaM2,
      wingspanM: spanM,
    }),
    crosswindForceN: pressure * windMps ** 2 * sideAreaM2 * SIDE_DRAG,
    dynamicSideN: pressure * (approachMps ** 2 + windMps ** 2) * areaM2,
    wingspanM: spanM,
    sideslipRad: Math.atan(windMps / approachMps),
    crosswindArmM: sideCentreX - cgX,
    yawMomentAtZero: 0,
    yawAngle: "full",
  });
  if (!Number.isFinite(crabRad))
    return unavailable("No crab angle balances this crosswind.");
  const maxDeg = rudder.maxDeflectionDeg.right;
  const rudderDeg = rudderRad * DEGREES;
  return {
    status: "ok",
    crosswindKmh: wind.value,
    approachKmh: approachMps * 3.6,
    rudderDeg,
    crabDeg: crabRad * DEGREES,
    maxDeg,
    holds: Math.abs(rudderDeg) <= maxDeg,
  };
}
