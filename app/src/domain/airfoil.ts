import {
  isGeneratable,
  nacaSection,
  thinAirfoil,
  type NacaSection,
} from "./naca";

/** A wing section of any family, with the published source of its shape. */
export interface AirfoilSection extends Omit<NacaSection, "family"> {
  family: NacaSection["family"] | "tabulated";
  source: string;
}

export const CLARK_Y = "clark-y";

/** Used for a wing until a section is chosen. */
export const DEFAULT_WING_AIRFOIL = CLARK_Y;

const CLARK_Y_SOURCE =
  "UIUC Airfoil Coordinates Database, CLARK Y AIRFOIL, m-selig.ae.illinois.edu/ads/coord/clarky.dat";

/**
 * Position along the chord, upper surface and lower surface, over the chord.
 * Copied from the file that `CLARK_Y_SOURCE` names. Heights are from the line
 * between the leading and trailing edges, not from the flat lower surface.
 */
const CLARK_Y_POINTS: readonly (readonly [number, number, number])[] = [
  [0.0, 0.0, 0.0],
  [0.0005, 0.002339, -0.00467],
  [0.001, 0.0037271, -0.0059418],
  [0.002, 0.0058025, -0.0078113],
  [0.004, 0.0089238, -0.0105126],
  [0.008, 0.013735, -0.0142862],
  [0.012, 0.0178581, -0.0169733],
  [0.02, 0.0253735, -0.0202723],
  [0.03, 0.0330215, -0.0226056],
  [0.04, 0.0391283, -0.0245211],
  [0.05, 0.0442753, -0.0260452],
  [0.06, 0.0487571, -0.0271277],
  [0.08, 0.0564308, -0.0284595],
  [0.1, 0.0629981, -0.0293786],
  [0.12, 0.0686204, -0.0299633],
  [0.14, 0.073436, -0.0302404],
  [0.16, 0.0775707, -0.0302546],
  [0.18, 0.0810687, -0.030049],
  [0.2, 0.0839202, -0.0296656],
  [0.22, 0.0861433, -0.0291445],
  [0.24, 0.0878308, -0.0285181],
  [0.26, 0.089084, -0.0278164],
  [0.28, 0.0900016, -0.0270696],
  [0.3, 0.0906804, -0.0263079],
  [0.32, 0.0911857, -0.0255565],
  [0.34, 0.0915079, -0.0248176],
  [0.36, 0.0916266, -0.024087],
  [0.38, 0.0915212, -0.0233606],
  [0.4, 0.0911712, -0.0226341],
  [0.42, 0.0905657, -0.0219042],
  [0.44, 0.0897175, -0.0211708],
  [0.46, 0.0886427, -0.0204353],
  [0.48, 0.0873572, -0.0196986],
  [0.5, 0.0858772, -0.0189619],
  [0.52, 0.0842145, -0.0182262],
  [0.54, 0.0823712, -0.0174914],
  [0.56, 0.080348, -0.0167572],
  [0.58, 0.0781451, -0.0160232],
  [0.6, 0.0757633, -0.0152893],
  [0.62, 0.0732055, -0.0145551],
  [0.64, 0.0704822, -0.0138207],
  [0.66, 0.0676046, -0.0130862],
  [0.68, 0.0645843, -0.0123515],
  [0.7, 0.0614329, -0.0116169],
  [0.72, 0.0581599, -0.0108823],
  [0.74, 0.0547675, -0.0101478],
  [0.76, 0.0512565, -0.0094133],
  [0.78, 0.0476281, -0.0086788],
  [0.8, 0.0438836, -0.0079443],
  [0.82, 0.0400245, -0.0072098],
  [0.84, 0.0360536, -0.0064753],
  [0.86, 0.031974, -0.0057408],
  [0.88, 0.0277891, -0.0050063],
  [0.9, 0.0235025, -0.0042718],
  [0.92, 0.0191156, -0.0035373],
  [0.94, 0.0146239, -0.0028028],
  [0.96, 0.0100232, -0.0020683],
  [0.97, 0.0076868, -0.0017011],
  [0.98, 0.0053335, -0.0013339],
  [0.99, 0.002969, -0.0009666],
  [1.0, 0.0005993, -0.0005993],
];

function clarkY(): AirfoilSection {
  const last = CLARK_Y_POINTS.length - 1;
  const x = CLARK_Y_POINTS.map(([at]) => at);
  // The table leaves the trailing edge 0.12% of the chord open.
  const upper = CLARK_Y_POINTS.map(([, y], i) => (i === last ? 0 : y));
  const lower = CLARK_Y_POINTS.map(([, , y], i) => (i === last ? 0 : y));
  const camber = x.map((_, i) => (upper[i] + lower[i]) / 2);
  const depth = x.map((_, i) => upper[i] - lower[i]);
  const thicknessToChord = Math.max(...depth);
  const maxCamber = Math.max(...camber);
  const slope = (at: number) => {
    const next = Math.max(
      1,
      x.findIndex((station) => station >= at)
    );
    return (camber[next] - camber[next - 1]) / (x[next] - x[next - 1]);
  };
  return {
    designation: CLARK_Y,
    name: "Clark Y",
    family: "tabulated",
    source: CLARK_Y_SOURCE,
    thicknessToChord,
    maxThicknessPosition: x[depth.indexOf(thicknessToChord)],
    maxCamber,
    maxCamberPosition: x[camber.indexOf(maxCamber)],
    symmetric: false,
    designLiftCoefficient: null,
    theory: thinAirfoil({ slope }),
    coordinates: {
      upperX: x,
      upperY: upper,
      lowerX: x,
      lowerY: lower,
      camberX: x,
      camberY: camber,
    },
  };
}

const CLARK_Y_SECTION = clarkY();

const isClarkY = (input: string) => /^clark[\s-]*y$/i.test(input.trim());

/**
 * The section with this name: the Clark Y from its table, or a NACA 4- or
 * 5-digit section from its equation. Throws for any other name.
 */
export function airfoilSection(input: string): AirfoilSection {
  if (isClarkY(input)) return CLARK_Y_SECTION;
  const section = nacaSection(input);
  return {
    ...section,
    source:
      section.family === "4-digit"
        ? "NACA Report 460, equation of the 4-digit sections"
        : "NACA Report 610, equation of the 5-digit sections",
  };
}

/** Scale the surface offsets about the same mean camber line. */
export function airfoilCoordinatesAtThickness(
  section: AirfoilSection,
  thickness: number
): AirfoilSection["coordinates"] {
  const { coordinates } = section;
  const { upperX, upperY, lowerX, lowerY, camberX, camberY } = coordinates;
  const own = Math.max(
    ...upperX.map((x, i) => Math.hypot(x - lowerX[i], upperY[i] - lowerY[i]))
  );
  const scale = thickness / own;
  const offset = (surface: number[], camber: number[]) =>
    surface.map((value, i) => camber[i] + (value - camber[i]) * scale);
  return {
    ...coordinates,
    upperX: offset(upperX, camberX),
    upperY: offset(upperY, camberY),
    lowerX: offset(lowerX, camberX),
    lowerY: offset(lowerY, camberY),
  };
}

/** Whether `airfoilSection` knows this name. */
export const isAirfoil = (input: string): boolean =>
  isClarkY(input) || isGeneratable(input);

/** What to call the section on screen, such as "Clark Y" or "NACA 4412". */
export const airfoilName = (designation: string): string =>
  isAirfoil(designation) ? airfoilSection(designation).name : designation;
