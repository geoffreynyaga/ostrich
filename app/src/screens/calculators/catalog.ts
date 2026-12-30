export interface CalculatorMeta {
  readonly id: "wing-loading" | "stall-speed" | "mtow";
  readonly path: string;
  readonly name: string;
  readonly shortTitle: string;
  readonly summary: string;
  readonly tex: string;
  readonly outputs: readonly string[];
  readonly guideSlug: string;
  readonly guideTitle: string;
}

export const CALCULATOR_CATALOG: readonly CalculatorMeta[] = [
  {
    id: "wing-loading",
    path: "/calculators/wing-loading",
    name: "Aircraft wing loading calculator",
    shortTitle: "Wing loading",
    summary:
      "Compute wing loading (W/S) in imperial and metric units, compare against typical aircraft categories, and inspect how wing area changes loading.",
    tex: "W/S = \\frac{W}{S}",
    outputs: ["Wing loading in lb/ft²", "Wing loading in kg/m² and N/m²", "Wing loading vs wing area curve"],
    guideSlug: "size-aircraft-wing",
    guideTitle: "How to size an aircraft wing",
  },
  {
    id: "stall-speed",
    path: "/calculators/stall-speed",
    name: "Aircraft stall speed calculator",
    shortTitle: "Stall speed",
    summary:
      "Compute true and equivalent stall speed from wing loading, maximum lift coefficient, and ISA altitude, with altitude and CLmax curves.",
    tex: "V_s = \\sqrt{\\frac{2\\,(W/S)}{\\rho\\,C_{L,\\max}}}",
    outputs: ["True stall speed (KTAS, m/s, mph)", "Equivalent stall speed (KEAS)", "ISA air density and altitude curve"],
    guideSlug: "size-aircraft-wing",
    guideTitle: "How to size an aircraft wing",
  },
  {
    id: "mtow",
    path: "/calculators/mtow",
    name: "Aircraft MTOW calculator",
    shortTitle: "Takeoff weight (MTOW)",
    summary:
      "Estimate maximum takeoff weight iteratively across Raymer, Gudmundsson, Roskam, and Sadraey methods with payload, fuel, and empty weight breakdown.",
    tex: "W_0 = \\frac{W_{\\text{crew}} + W_{\\text{payload}}}{1 - W_f/W_0 - W_e/W_0}",
    outputs: ["Converged MTOW across four methods", "Payload, fuel, and empty weight breakdown", "Iterative weight convergence chart"],
    guideSlug: "estimate-aircraft-mtow",
    guideTitle: "How to estimate aircraft maximum takeoff weight",
  },
];

export function getCalculatorById(id: string): CalculatorMeta | undefined {
  return CALCULATOR_CATALOG.find((item) => item.id === id);
}
