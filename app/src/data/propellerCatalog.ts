export interface PropellerProduct {
  id: string;
  name: string;
  sku: string | null;
  productUrl: string;
  diameterIn: number | null;
  pitchIn: number | null;
  weightG: number | null;
  material: string | null;
  propulsion: string[] | null;
  configuration: "pair" | "tractor" | "pusher" | null;
  rotation: string[] | null;
  maxRpm: number | null;
  bladeCount: number | null;
}

let products: PropellerProduct[] | undefined;

/** Loaded on first use, so the catalogue stays out of the main bundle. */
export async function propellerCatalog(): Promise<PropellerProduct[]> {
  const { default: raw } = await import("./propellers.json?raw");
  return (products ??= JSON.parse(raw).propellers);
}
