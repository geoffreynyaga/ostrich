/**
 * The standard atmosphere in SI units, by geometric height above sea level.
 * Temperature falls to the tropopause at 11 km and holds above it, to 20 km.
 */
import {
  densityAt,
  M_PER_FT,
  SEA_LEVEL_DENSITY_KG_M3,
  SEA_LEVEL_DENSITY_SLUG_FT3,
} from "./constants";

/** ISA sea-level temperature (K), lapse rate (K/m) and tropopause (m): ISO 2533:1975. */
const SEA_LEVEL_TEMPERATURE_K = 288.15;
const LAPSE_K_PER_M = 0.0065;
const TROPOPAUSE_M = 11_000;

/** Ratio of specific heats and gas constant of air, J/(kg·K): ISO 2533:1975. */
const HEAT_RATIO = 1.4;
const GAS_CONSTANT = 287.05287;

/** Sutherland's constants for air, kg/(m·s·√K) and K: US Standard Atmosphere, 1976. */
const SUTHERLAND_BETA = 1.458e-6;
const SUTHERLAND_S = 110.4;

const temperatureK = (altitudeM: number): number =>
  SEA_LEVEL_TEMPERATURE_K -
  LAPSE_K_PER_M * Math.max(0, Math.min(TROPOPAUSE_M, altitudeM));

/** Standard-day air density, on the lapse `densityAt` uses. */
export const densityKgM3 = (altitudeM: number): number =>
  (SEA_LEVEL_DENSITY_KG_M3 * densityAt(altitudeM / M_PER_FT)) /
  SEA_LEVEL_DENSITY_SLUG_FT3;

/** Standard-day dynamic viscosity by Sutherland's law (Pa·s). */
export function dynamicViscosityPaS(altitudeM: number): number {
  const tempK = temperatureK(altitudeM);
  return (SUTHERLAND_BETA * tempK ** 1.5) / (tempK + SUTHERLAND_S);
}

/** Standard-day speed of sound (m/s). */
export const speedOfSoundMps = (altitudeM: number): number =>
  Math.sqrt(HEAT_RATIO * GAS_CONSTANT * temperatureK(altitudeM));
