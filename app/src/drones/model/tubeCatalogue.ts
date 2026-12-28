import { TUBE_MATERIALS, type Tube } from "./tube";

const MM_PER_INCH = 25.4;

/** A tube that a shop sells by this size. */
export interface SoldTube extends Tube {
  supplier: string;
  /** The page that gives the size. */
  source: string;
  /** Longest single piece sold, in metres. */
  longestM: number;
}

const materialOf = (id: string) =>
  TUBE_MATERIALS.find((material) => material.id === id)!;
const carbon = materialOf("carbon");
const aluminium = materialOf("aluminium");

/** Outside and inside diameter in mm, woven finish. */
const EASY_COMPOSITES = [
  [10, 8],
  [12, 10],
  [14, 12],
  [16, 14],
  [18, 16],
  [20, 18],
  [25, 23],
  [25, 22],
  [30, 27],
  [40, 37],
  [50, 47],
  [60, 57],
].map(([outerMm, inside]): SoldTube => ({
  outerMm,
  wallMm: (outerMm - inside) / 2,
  material: carbon,
  supplier: "Easy Composites",
  source: "https://www.easycomposites.co.uk/woven-finish-carbon-fibre-tube",
  longestM: 2,
}));

/** Outside and inside diameter in mm, matte twill finish. */
const THREE_DXR = [
  [10, 8],
  [12, 10],
  [12, 8],
  [14, 12],
  [15, 13],
  [16, 14],
  [18, 16],
  [19, 17],
  [20, 18],
  [20, 16],
  [25, 23],
  [25, 22],
  [25, 21],
  [28, 26],
  [28, 25],
  [28, 24],
  [30, 28],
  [30, 27],
  [30, 26],
  [35, 31],
  [40, 36],
].map(([outerMm, inside]): SoldTube => ({
  outerMm,
  wallMm: (outerMm - inside) / 2,
  material: carbon,
  supplier: "3DXR",
  source:
    "https://www.3dxr.co.uk/products/3dxr-roll-wrapped-carbon-fibre-tubes-matte-1000mm",
  longestM: 1,
}));

const DRAGONPLATE_WALLS: { wall: number; page: string }[] = [
  { wall: 0.03, page: "-thin-wall" },
  { wall: 0.0625, page: "" },
  { wall: 0.0937, page: "" },
  { wall: 0.125, page: "" },
];
/** Inside diameter in inches, as sold and as its page address spells it. */
const DRAGONPLATE = (
  [
    [0.625, "0625"],
    [0.75, "075"],
    [0.875, "0875"],
    [1, "1"],
    [1.125, "1125"],
    [1.25, "125"],
    [1.375, "1375"],
    [1.5, "15"],
    [1.75, "175"],
    [2, "2"],
  ] as const
).flatMap(([inside, name]) =>
  DRAGONPLATE_WALLS.map(({ wall, page }): SoldTube => ({
    outerMm: (inside + 2 * wall) * MM_PER_INCH,
    wallMm: wall * MM_PER_INCH,
    material: carbon,
    supplier: "DragonPlate",
    source: `https://dragonplate.com/carbon-fiber-roll-wrapped-twill-tube-${name}-id-x-96${page}-gloss-finish`,
    longestM: (96 * MM_PER_INCH) / 1000,
  }))
);

/** Outside diameter and wall in inches, with the part number. */
const AIRCRAFT_SPRUCE = (
  [
    [0.5, 0.058, "35900"],
    [0.625, 0.035, "36000"],
    [0.625, 0.065, "36100"],
    [0.75, 0.049, "36200"],
    [0.75, 0.058, "36300"],
    [0.875, 0.058, "36400"],
    [1, 0.035, "36600"],
    [1, 0.049, "36610"],
    [1, 0.058, "36700"],
    [1, 0.065, "36800"],
    [1, 0.083, "36850"],
    [1, 0.095, "36900"],
    [1.125, 0.058, "37000"],
    [1.25, 0.035, "37200"],
    [1.25, 0.049, "37210"],
    [1.25, 0.058, "37300"],
    [1.25, 0.065, "37400"],
    [1.375, 0.058, "37500"],
    [1.5, 0.065, "37800"],
    [1.625, 0.058, "37900"],
    [1.875, 0.058, "38000"],
  ] as const
).map(([outer, wall, part]): SoldTube => ({
  outerMm: outer * MM_PER_INCH,
  wallMm: wall * MM_PER_INCH,
  material: aluminium,
  supplier: "Aircraft Spruce",
  source: `https://www.aircraftspruce.com/catalog/pnpages/03-${part}.php`,
  longestM: (12 * 12 * MM_PER_INCH) / 1000,
}));

/**
 * Tubes on sale, read from each supplier's page in December 2026. Carbon walls
 * under 0.75 mm are left out, as Keane et al., section 14.1, start there.
 */
export const SOLD_TUBES: SoldTube[] = [
  ...EASY_COMPOSITES,
  ...THREE_DXR,
  ...DRAGONPLATE,
  ...AIRCRAFT_SPRUCE,
];

const inches = (mm: number, decimals: number) =>
  Number((mm / MM_PER_INCH).toFixed(decimals));

/** "25.4 × 1.24 mm (1 × 0.049 in)", outside diameter by wall. */
export const sizeLabel = ({ outerMm, wallMm }: Tube) =>
  `${Number(outerMm.toFixed(1))} × ${Number(wallMm.toFixed(2))} mm (${inches(outerMm, 2)} × ${inches(wallMm, 3)} in)`;
