import { z } from "zod";

import { MtowSizingError } from "../../api/mtowSizing";
import { calculateMtowSizing } from "../../compute/mtowSizing";
import type { ServerData } from "../../containers/InitialSizing/types";
import {
  AIRCRAFT_CATEGORY_META,
  AIRCRAFT_TYPE_CATALOG,
  getAircraftCategoryMeta,
  getEmptyWeightConstants,
} from "../../data/aircraftTypes";
import { densityKgM3 } from "../../domain/atmosphere";
import {
  BAGGAGE_PER_PASSENGER_LB,
  CREW_WEIGHT_LB,
  FT2_PER_M2,
  FT_PER_STATUTE_MILE,
  GRAVITY_MPS2,
  KG_PER_LB,
  KNOT_TO_FPS,
  KNOT_TO_MPS,
  M_PER_FT,
  MAX_ISA_ALTITUDE_FT,
  PASSENGER_WEIGHT_LB,
  SEA_LEVEL_DENSITY_SLUG_FT3,
  SECONDS_PER_HOUR,
  densityAt,
} from "../../domain/constants";

export type UnitSystem = "imperial" | "metric";

export interface AdvisoryWarning {
  readonly field: string;
  readonly message: string;
}

export interface ValidationFailure<FieldKey extends string> {
  readonly ok: false;
  readonly missingFields: readonly FieldKey[];
  readonly fieldErrors: Partial<Record<FieldKey, string>>;
  readonly formError?: string;
}

export interface ValidationSuccess<Result> {
  readonly ok: true;
  readonly result: Result;
  readonly warnings: readonly AdvisoryWarning[];
}

export type CalculatorEvaluation<FieldKey extends string, Result> =
  | ValidationFailure<FieldKey>
  | ValidationSuccess<Result>;

const MAX_ISA_ALTITUDE_M = MAX_ISA_ALTITUDE_FT * M_PER_FT;

/**
 * Parses a required numeric text input without allowing blank strings to coerce to 0.
 */
export function requiredNumberField(
  label: string,
  constraints: {
    gt?: number;
    gte?: number;
    lte?: number;
    integer?: boolean;
    unit?: string;
  } = {}
) {
  const unitSuffix = constraints.unit ? ` ${constraints.unit}` : "";
  return z
    .string()
    .transform((raw) => raw.trim())
    .refine((val) => val.length > 0, {
      message: `${label} is required.`,
    })
    .transform((val) => Number(val))
    .refine((num) => Number.isFinite(num), {
      message: `${label} must be a valid number.`,
    })
    .refine((num) => (constraints.integer ? Number.isInteger(num) : true), {
      message: `${label} must be a whole number.`,
    })
    .refine(
      (num) => (constraints.gt !== undefined ? num > constraints.gt : true),
      {
        message: `${label} must be greater than ${constraints.gt}${unitSuffix}.`,
      }
    )
    .refine(
      (num) => (constraints.gte !== undefined ? num >= constraints.gte : true),
      {
        message: `${label} must be at least ${constraints.gte}${unitSuffix}.`,
      }
    )
    .refine(
      (num) => (constraints.lte !== undefined ? num <= constraints.lte : true),
      {
        message: `${label} must be at most ${constraints.lte}${unitSuffix}.`,
      }
    );
}

function collectZodErrors<FieldKey extends string>(
  rawInputs: Record<FieldKey, string>,
  issues: readonly z.core.$ZodIssue[]
): ValidationFailure<FieldKey> {
  const missingFields: FieldKey[] = [];
  const fieldErrors: Partial<Record<FieldKey, string>> = {};

  for (const issue of issues) {
    const key = String(issue.path[0] ?? "") as FieldKey;
    if (!key) continue;
    if (!(key in fieldErrors)) {
      fieldErrors[key] = issue.message;
    }
    if (
      typeof rawInputs[key] === "string" &&
      rawInputs[key].trim() === "" &&
      !missingFields.includes(key)
    ) {
      missingFields.push(key);
    }
  }

  return { ok: false, missingFields, fieldErrors };
}

/* -------------------------------------------------------------------------- */
/* 1. Wing Loading Calculator                                                 */
/* -------------------------------------------------------------------------- */

export type WingLoadingField = "weight" | "wingArea";

export interface WingLoadingInputs {
  weight: string;
  wingArea: string;
}

export const EMPTY_WING_LOADING_INPUTS: WingLoadingInputs = {
  weight: "",
  wingArea: "",
};

/**
 * Four-seat single-engine general aviation trainer (Cessna 172S published spec:
 * 2,550 lb max takeoff weight, 174 ft² wing area; Gudmundsson Ch. 3 / Raymer Table 5.5).
 */
export const WING_LOADING_WORKED_EXAMPLE: Record<
  UnitSystem,
  {
    readonly label: string;
    readonly inputs: WingLoadingInputs;
  }
> = {
  imperial: {
    label: "Four-seat single-engine trainer (2,550 lb, 174 ft²)",
    inputs: { weight: "2550", wingArea: "174" },
  },
  metric: {
    label: "Four-seat single-engine trainer (1,157 kg, 16.2 m²)",
    inputs: { weight: "1157", wingArea: "16.2" },
  },
};

export interface WingLoadingResult {
  readonly weightLb: number;
  readonly massKg: number;
  readonly wingAreaFt2: number;
  readonly wingAreaM2: number;
  readonly wingLoadingLbFt2: number;
  readonly wingLoadingKgM2: number;
  readonly wingLoadingNM2: number;
  readonly closestCategory: {
    readonly label: string;
    readonly typicalLbFt2: number;
  };
  readonly curve: readonly (readonly [area: number, loading: number])[];
}

const wingLoadingSchema = (units: UnitSystem) =>
  z.object({
    weight: requiredNumberField(
      units === "imperial" ? "Aircraft weight" : "Aircraft mass",
      { gt: 0, unit: units === "imperial" ? "lb" : "kg" }
    ),
    wingArea: requiredNumberField("Wing area", {
      gt: 0,
      unit: units === "imperial" ? "ft²" : "m²",
    }),
  });

const CATEGORY_WING_LOADINGS = AIRCRAFT_TYPE_CATALOG.flatMap((entry) => {
  const typical = AIRCRAFT_CATEGORY_META[entry.value]?.typicalWingLoadingLbFt2;
  if (typical === null || typical === undefined) return [];
  return [
    {
      value: entry.value,
      label: `${entry.group}: ${entry.label}`,
      typicalLbFt2: typical,
    },
  ];
});

export function evaluateWingLoading(
  inputs: WingLoadingInputs,
  units: UnitSystem
): CalculatorEvaluation<WingLoadingField, WingLoadingResult> {
  const parsed = wingLoadingSchema(units).safeParse(inputs);
  if (!parsed.success) {
    return collectZodErrors(inputs, parsed.error.issues);
  }

  const weightLb =
    units === "imperial"
      ? parsed.data.weight
      : parsed.data.weight / KG_PER_LB;
  const massKg =
    units === "imperial"
      ? parsed.data.weight * KG_PER_LB
      : parsed.data.weight;
  const wingAreaFt2 =
    units === "imperial"
      ? parsed.data.wingArea
      : parsed.data.wingArea * FT2_PER_M2;
  const wingAreaM2 =
    units === "imperial"
      ? parsed.data.wingArea / FT2_PER_M2
      : parsed.data.wingArea;

  const wingLoadingLbFt2 = weightLb / wingAreaFt2;
  const wingLoadingKgM2 = massKg / wingAreaM2;
  const wingLoadingNM2 = (massKg * GRAVITY_MPS2) / wingAreaM2;

  let closestCategory = CATEGORY_WING_LOADINGS[0];
  let smallestDiff = Math.abs(
    wingLoadingLbFt2 - closestCategory.typicalLbFt2
  );
  for (const cat of CATEGORY_WING_LOADINGS) {
    const diff = Math.abs(wingLoadingLbFt2 - cat.typicalLbFt2);
    if (diff < smallestDiff) {
      smallestDiff = diff;
      closestCategory = cat;
    }
  }

  const centerArea = units === "imperial" ? wingAreaFt2 : wingAreaM2;
  const numerator = units === "imperial" ? weightLb : massKg;
  const minArea = centerArea * 0.5;
  const maxArea = centerArea * 1.6;
  const steps = 40;
  const curve = Array.from({ length: steps + 1 }, (_, i) => {
    const area = minArea + ((maxArea - minArea) * i) / steps;
    return [area, numerator / area] as const;
  });

  const warnings: AdvisoryWarning[] = [];
  if (wingLoadingLbFt2 < 4) {
    warnings.push({
      field: "weight",
      message:
        "Wing loading is below 4 lb/ft² (20 kg/m²), lighter than typical crewed sailplanes (~6 lb/ft²).",
    });
  } else if (wingLoadingLbFt2 > 150) {
    warnings.push({
      field: "weight",
      message:
        "Wing loading exceeds 150 lb/ft² (732 kg/m²), above typical commercial jet transports (~120 lb/ft²).",
    });
  }

  return {
    ok: true,
    result: {
      weightLb,
      massKg,
      wingAreaFt2,
      wingAreaM2,
      wingLoadingLbFt2,
      wingLoadingKgM2,
      wingLoadingNM2,
      closestCategory: {
        label: closestCategory.label,
        typicalLbFt2: closestCategory.typicalLbFt2,
      },
      curve,
    },
    warnings,
  };
}

export function convertWingLoadingInputs(
  inputs: WingLoadingInputs,
  from: UnitSystem,
  to: UnitSystem
): WingLoadingInputs {
  if (from === to) return inputs;
  const convert = (raw: string, factor: number, decimals: number) => {
    const trimmed = raw.trim();
    if (!trimmed) return "";
    const num = Number(trimmed);
    if (!Number.isFinite(num)) return raw;
    return Number((num * factor).toFixed(decimals)).toString();
  };
  return {
    weight: convert(
      inputs.weight,
      to === "metric" ? KG_PER_LB : 1 / KG_PER_LB,
      1
    ),
    wingArea: convert(
      inputs.wingArea,
      to === "metric" ? 1 / FT2_PER_M2 : FT2_PER_M2,
      2
    ),
  };
}

/* -------------------------------------------------------------------------- */
/* 2. Stall Speed Calculator                                                  */
/* -------------------------------------------------------------------------- */

export type StallSpeedField = "wingLoading" | "clMax" | "altitude";

export interface StallSpeedInputs {
  wingLoading: string;
  clMax: string;
  altitude: string;
}

export const EMPTY_STALL_SPEED_INPUTS: StallSpeedInputs = {
  wingLoading: "",
  clMax: "",
  altitude: "",
};

/**
 * Light single-engine aircraft in landing configuration at 5,000 ft ISA
 * (W/S = 14.7 lb/ft², CL_max = 1.9, h = 5,000 ft; Gudmundsson Ch. 3 / Ch. 16).
 */
export const STALL_SPEED_WORKED_EXAMPLE: Record<
  UnitSystem,
  {
    readonly label: string;
    readonly inputs: StallSpeedInputs;
  }
> = {
  imperial: {
    label: "Light single-engine trainer with landing flaps at 5,000 ft",
    inputs: { wingLoading: "14.7", clMax: "1.9", altitude: "5000" },
  },
  metric: {
    label: "Light single-engine trainer with landing flaps at 1,524 m",
    inputs: { wingLoading: "71.8", clMax: "1.9", altitude: "1524" },
  },
};

export interface StallSpeedResult {
  readonly wingLoadingLbFt2: number;
  readonly wingLoadingKgM2: number;
  readonly clMax: number;
  readonly altitudeFt: number;
  readonly altitudeM: number;
  readonly densitySlugFt3: number;
  readonly densityKgM3: number;
  readonly densityRatio: number;
  readonly stallSpeedKtas: number;
  readonly stallSpeedKeas: number;
  readonly stallSpeedFps: number;
  readonly stallSpeedMps: number;
  readonly stallSpeedKmh: number;
  readonly stallSpeedMph: number;
  readonly approachSpeedKtas: number;
  readonly approachSpeedMps: number;
  readonly altitudeCurveTas: readonly (readonly [alt: number, speed: number])[];
  readonly altitudeCurveEas: readonly (readonly [alt: number, speed: number])[];
  readonly clMaxCurveTas: readonly (readonly [cl: number, speed: number])[];
}

const stallSpeedSchema = (units: UnitSystem) =>
  z.object({
    wingLoading: requiredNumberField("Wing loading", {
      gt: 0,
      unit: units === "imperial" ? "lb/ft²" : "kg/m²",
    }),
    clMax: requiredNumberField("Maximum lift coefficient", { gt: 0 }),
    altitude: requiredNumberField("Altitude", {
      gte: 0,
      lte:
        units === "imperial"
          ? MAX_ISA_ALTITUDE_FT
          : Math.floor(MAX_ISA_ALTITUDE_M),
      unit: units === "imperial" ? "ft" : "m",
    }),
  });

const FPS_TO_MPH = SECONDS_PER_HOUR / FT_PER_STATUTE_MILE;

export function evaluateStallSpeed(
  inputs: StallSpeedInputs,
  units: UnitSystem
): CalculatorEvaluation<StallSpeedField, StallSpeedResult> {
  const parsed = stallSpeedSchema(units).safeParse(inputs);
  if (!parsed.success) {
    return collectZodErrors(inputs, parsed.error.issues);
  }

  const wingLoadingLbFt2 =
    units === "imperial"
      ? parsed.data.wingLoading
      : (parsed.data.wingLoading / KG_PER_LB) / FT2_PER_M2;
  const wingLoadingKgM2 =
    units === "imperial"
      ? parsed.data.wingLoading * KG_PER_LB * FT2_PER_M2
      : parsed.data.wingLoading;
  const { clMax } = parsed.data;
  const altitudeFt =
    units === "imperial"
      ? parsed.data.altitude
      : parsed.data.altitude / M_PER_FT;
  const altitudeM = altitudeFt * M_PER_FT;

  const densitySlugFt3 = densityAt(altitudeFt);
  const rhoKgM3 = densityKgM3(altitudeM);
  const densityRatio = densitySlugFt3 / SEA_LEVEL_DENSITY_SLUG_FT3;

  const stallSpeedFps = Math.sqrt(
    (2 * wingLoadingLbFt2) / (densitySlugFt3 * clMax)
  );
  const stallSpeedKtas = stallSpeedFps / KNOT_TO_FPS;
  const stallSpeedMps = stallSpeedKtas * KNOT_TO_MPS;
  const stallSpeedKmh = stallSpeedMps * 3.6;
  const stallSpeedMph = stallSpeedFps * FPS_TO_MPH;

  const stallSpeedEasFps = Math.sqrt(
    (2 * wingLoadingLbFt2) / (SEA_LEVEL_DENSITY_SLUG_FT3 * clMax)
  );
  const stallSpeedKeas = stallSpeedEasFps / KNOT_TO_FPS;
  const stallSpeedEasMps = stallSpeedKeas * KNOT_TO_MPS;

  const approachSpeedKtas = 1.3 * stallSpeedKtas;
  const approachSpeedMps = 1.3 * stallSpeedMps;

  // Altitude sweep from sea level up to max(20,000 ft, altitude + 4,000 ft), capped at ISA limit.
  const maxAltFt = Math.min(
    MAX_ISA_ALTITUDE_FT,
    Math.max(20_000, Math.ceil((altitudeFt + 4_000) / 2_000) * 2_000)
  );
  const altSteps = 40;
  const altitudeCurveTas = Array.from({ length: altSteps + 1 }, (_, i) => {
    const hFt = (maxAltFt * i) / altSteps;
    const rho = densityAt(hFt);
    const ktas =
      Math.sqrt((2 * wingLoadingLbFt2) / (rho * clMax)) / KNOT_TO_FPS;
    return units === "imperial"
      ? ([hFt, ktas] as const)
      : ([hFt * M_PER_FT, ktas * KNOT_TO_MPS] as const);
  });
  const altitudeCurveEas = [
    [0, units === "imperial" ? stallSpeedKeas : stallSpeedEasMps] as const,
    [
      units === "imperial" ? maxAltFt : maxAltFt * M_PER_FT,
      units === "imperial" ? stallSpeedKeas : stallSpeedEasMps,
    ] as const,
  ];

  // CL_max sweep around the operating point.
  const minCl = Math.max(0.4, Math.min(0.8, clMax * 0.5));
  const maxCl = Math.max(3.0, clMax * 1.4);
  const clSteps = 40;
  const clMaxCurveTas = Array.from({ length: clSteps + 1 }, (_, i) => {
    const cl = minCl + ((maxCl - minCl) * i) / clSteps;
    const ktas =
      Math.sqrt((2 * wingLoadingLbFt2) / (densitySlugFt3 * cl)) / KNOT_TO_FPS;
    return [cl, units === "imperial" ? ktas : ktas * KNOT_TO_MPS] as const;
  });

  const warnings: AdvisoryWarning[] = [];
  if (clMax < 0.8 || clMax > 3.5) {
    warnings.push({
      field: "clMax",
      message:
        "Maximum lift coefficient is outside the typical 0.8–3.5 range for clean wings and mechanical high-lift flaps.",
    });
  }
  if (wingLoadingLbFt2 < 4 || wingLoadingLbFt2 > 150) {
    warnings.push({
      field: "wingLoading",
      message:
        "Wing loading is outside the typical 4–150 lb/ft² (20–732 kg/m²) range for crewed aircraft.",
    });
  }

  return {
    ok: true,
    result: {
      wingLoadingLbFt2,
      wingLoadingKgM2,
      clMax,
      altitudeFt,
      altitudeM,
      densitySlugFt3,
      densityKgM3: rhoKgM3,
      densityRatio,
      stallSpeedKtas,
      stallSpeedKeas,
      stallSpeedFps,
      stallSpeedMps,
      stallSpeedKmh,
      stallSpeedMph,
      approachSpeedKtas,
      approachSpeedMps,
      altitudeCurveTas,
      altitudeCurveEas,
      clMaxCurveTas,
    },
    warnings,
  };
}

export function convertStallSpeedInputs(
  inputs: StallSpeedInputs,
  from: UnitSystem,
  to: UnitSystem
): StallSpeedInputs {
  if (from === to) return inputs;
  const convert = (raw: string, factor: number, decimals: number) => {
    const trimmed = raw.trim();
    if (!trimmed) return "";
    const num = Number(trimmed);
    if (!Number.isFinite(num)) return raw;
    return Number((num * factor).toFixed(decimals)).toString();
  };
  const wsFactor = KG_PER_LB * FT2_PER_M2;
  return {
    wingLoading: convert(
      inputs.wingLoading,
      to === "metric" ? wsFactor : 1 / wsFactor,
      2
    ),
    clMax: inputs.clMax,
    altitude: convert(
      inputs.altitude,
      to === "metric" ? M_PER_FT : 1 / M_PER_FT,
      0
    ),
  };
}

/* -------------------------------------------------------------------------- */
/* 3. MTOW Sizing Calculator                                                  */
/* -------------------------------------------------------------------------- */

export type MtowCalcField =
  | "aircraftType"
  | "crew"
  | "pax"
  | "payloadLb"
  | "rangeKm"
  | "altitudeFt"
  | "aspectRatio"
  | "ldMax"
  | "propellerEfficiency"
  | "cruiseSpeedKnots"
  | "sfc";

export interface MtowCalcInputs {
  aircraftType: string;
  crew: string;
  pax: string;
  payloadLb: string;
  rangeKm: string;
  altitudeFt: string;
  aspectRatio: string;
  ldMax: string;
  propellerEfficiency: string;
  cruiseSpeedKnots: string;
  sfc: string;
}

export const EMPTY_MTOW_CALC_INPUTS: MtowCalcInputs = {
  aircraftType: "",
  crew: "",
  pax: "",
  payloadLb: "",
  rangeKm: "",
  altitudeFt: "",
  aspectRatio: "",
  ldMax: "",
  propellerEfficiency: "",
  cruiseSpeedKnots: "",
  sfc: "",
};

/**
 * Four-seat single-engine general aviation cross-country mission
 * (Raymer Ch. 3 propeller Breguet sizing; 1 pilot, 3 passengers, 1,100 km range).
 */
export const MTOW_WORKED_EXAMPLE: {
  readonly label: string;
  readonly inputs: MtowCalcInputs;
} = {
  label: "Four-seat single-engine GA cross-country (1,100 km range)",
  inputs: {
    aircraftType: "GA_Single",
    crew: "1",
    pax: "3",
    payloadLb: "50",
    rangeKm: "1100",
    altitudeFt: "8000",
    aspectRatio: "7.5",
    ldMax: "13",
    propellerEfficiency: "0.80",
    cruiseSpeedKnots: "",
    sfc: "0.45",
  },
};

export interface MtowMethodSummary {
  readonly id: "raymer" | "gudmundsson" | "roskam" | "sadraey";
  readonly name: string;
  readonly mtowLb: number;
  readonly mtowKg: number;
  readonly emptyLb: number;
  readonly fuelLb: number;
  readonly emptyFraction: number;
  readonly fuelFraction: number;
  readonly curve: readonly number[];
}

export interface MtowCalcResult {
  readonly aircraftType: string;
  readonly propulsion: "piston" | "turboprop" | "jet" | "unpowered";
  readonly crewWeightLb: number;
  readonly passengerWeightLb: number;
  readonly baggageWeightLb: number;
  readonly extraPayloadLb: number;
  readonly usefulLoadLb: number;
  readonly averageMtowLb: number;
  readonly averageMtowKg: number;
  readonly averageEmptyLb: number;
  readonly averageFuelLb: number;
  readonly wtoGuess: readonly number[];
  readonly methods: readonly MtowMethodSummary[];
  readonly solver: ServerData;
}

export function evaluateMtowCalculator(
  inputs: MtowCalcInputs
): CalculatorEvaluation<MtowCalcField, MtowCalcResult> {
  const categoryValid = getEmptyWeightConstants(inputs.aircraftType) !== null;
  const propulsion = categoryValid
    ? getAircraftCategoryMeta(inputs.aircraftType).propulsion
    : null;

  const baseSchema = z.object({
    aircraftType: z
      .string()
      .trim()
      .min(1, "Select an aircraft category.")
      .refine((v) => getEmptyWeightConstants(v) !== null, {
        message: "Select a supported aircraft category.",
      }),
    crew: requiredNumberField("Crew count", { gte: 1, integer: true }),
    pax: requiredNumberField("Passenger count", { gte: 0, integer: true }),
    payloadLb: requiredNumberField("Extra payload", { gte: 0, unit: "lb" }),
    rangeKm: requiredNumberField("Design range", { gt: 0, unit: "km" }),
    altitudeFt: requiredNumberField("Cruise altitude", {
      gte: 0,
      lte: MAX_ISA_ALTITUDE_FT,
      unit: "ft",
    }),
    aspectRatio: requiredNumberField("Aspect ratio", { gt: 0 }),
    ldMax: requiredNumberField("Maximum lift-to-drag ratio", { gt: 0 }),
    propellerEfficiency:
      propulsion === "piston" || propulsion === "turboprop"
        ? requiredNumberField("Propeller efficiency", { gt: 0, lte: 1 })
        : z.string().transform(() => 1),
    cruiseSpeedKnots:
      propulsion === "jet"
        ? requiredNumberField("Cruise speed", { gt: 0, unit: "kt" })
        : z.string().transform(() => undefined),
    sfc:
      propulsion === "piston" || propulsion === "turboprop" || propulsion === "jet"
        ? requiredNumberField(
            propulsion === "jet"
              ? "Thrust specific fuel consumption"
              : "Brake specific fuel consumption",
            { gt: 0 }
          )
        : z.string().transform(() => undefined),
  });

  const parsed = baseSchema.safeParse(inputs);
  if (!parsed.success) {
    return collectZodErrors(inputs, parsed.error.issues);
  }

  const { data } = parsed;
  const resolvedPropulsion = getAircraftCategoryMeta(data.aircraftType).propulsion;

  let solver: ServerData;
  try {
    solver = calculateMtowSizing({
      aircraft_type: data.aircraftType,
      altitude: data.altitudeFt,
      pax: data.pax,
      crew: data.crew,
      payloadLb: data.payloadLb,
      range: data.rangeKm,
      propellerEfficiency: data.propellerEfficiency,
      cruiseSpeedKnots: data.cruiseSpeedKnots,
      sfc: data.sfc,
      ldMax: data.ldMax,
      aspectRatio: data.aspectRatio,
      xAxisLimits: [500, 100_000],
    });
  } catch (error) {
    const message =
      error instanceof MtowSizingError
        ? error.message
        : "No physical MTOW solution was found for these inputs.";
    return {
      ok: false,
      missingFields: [],
      fieldErrors: {},
      formError: message,
    };
  }

  const crewWeightLb = data.crew * CREW_WEIGHT_LB;
  const passengerWeightLb = data.pax * PASSENGER_WEIGHT_LB;
  const baggageWeightLb = data.pax * BAGGAGE_PER_PASSENGER_LB;
  const extraPayloadLb = data.payloadLb;
  const usefulLoadLb =
    crewWeightLb + passengerWeightLb + baggageWeightLb + extraPayloadLb;

  const {
    finalMTOW,
    emptyWeightFraction,
    fuelFraction,
    wtoGuess,
    raymerIntersect,
    gudmundssonIntersect,
    roskamIntersect,
    sadraeyIntersect,
    wtoYaxisRaymer,
    wtoYaxisGud,
    wtoYaxisRoskam,
    wtoYaxisSadraey,
  } = solver;

  if (
    finalMTOW === undefined ||
    !emptyWeightFraction ||
    !fuelFraction ||
    !wtoGuess ||
    !raymerIntersect?.length ||
    !gudmundssonIntersect?.length ||
    !roskamIntersect?.length ||
    !sadraeyIntersect?.length ||
    !wtoYaxisRaymer ||
    !wtoYaxisGud ||
    !wtoYaxisRoskam ||
    !wtoYaxisSadraey
  ) {
    return {
      ok: false,
      missingFields: [],
      fieldErrors: {},
      formError: "No physical MTOW solution was found for these inputs.",
    };
  }

  const methods: MtowMethodSummary[] = [
    {
      id: "raymer",
      name: "Raymer",
      mtowLb: raymerIntersect[0],
      mtowKg: raymerIntersect[0] * KG_PER_LB,
      emptyLb: raymerIntersect[0] * emptyWeightFraction.raymer,
      fuelLb: raymerIntersect[0] * fuelFraction.raymer,
      emptyFraction: emptyWeightFraction.raymer,
      fuelFraction: fuelFraction.raymer,
      curve: wtoYaxisRaymer,
    },
    {
      id: "gudmundsson",
      name: "Gudmundsson",
      mtowLb: gudmundssonIntersect[0],
      mtowKg: gudmundssonIntersect[0] * KG_PER_LB,
      emptyLb: gudmundssonIntersect[0] * emptyWeightFraction.gudmundsson,
      fuelLb: gudmundssonIntersect[0] * fuelFraction.gudmundsson,
      emptyFraction: emptyWeightFraction.gudmundsson,
      fuelFraction: fuelFraction.gudmundsson,
      curve: wtoYaxisGud,
    },
    {
      id: "roskam",
      name: "Roskam",
      mtowLb: roskamIntersect[0],
      mtowKg: roskamIntersect[0] * KG_PER_LB,
      emptyLb: roskamIntersect[0] * emptyWeightFraction.roskam,
      fuelLb: roskamIntersect[0] * fuelFraction.roskam,
      emptyFraction: emptyWeightFraction.roskam,
      fuelFraction: fuelFraction.roskam,
      curve: wtoYaxisRoskam,
    },
    {
      id: "sadraey",
      name: "Sadraey",
      mtowLb: sadraeyIntersect[0],
      mtowKg: sadraeyIntersect[0] * KG_PER_LB,
      emptyLb: sadraeyIntersect[0] * emptyWeightFraction.sadraey,
      fuelLb: sadraeyIntersect[0] * fuelFraction.sadraey,
      emptyFraction: emptyWeightFraction.sadraey,
      fuelFraction: fuelFraction.sadraey,
      curve: wtoYaxisSadraey,
    },
  ];

  const averageMtowLb = finalMTOW;
  const averageMtowKg = averageMtowLb * KG_PER_LB;
  const averageEmptyLb =
    methods.reduce((sum, m) => sum + m.emptyLb, 0) / methods.length;
  const averageFuelLb =
    methods.reduce((sum, m) => sum + m.fuelLb, 0) / methods.length;

  const warnings: AdvisoryWarning[] = [];
  if (data.ldMax < 5 || data.ldMax > 50) {
    warnings.push({
      field: "ldMax",
      message:
        "Maximum L/D is outside the typical 5–50 range (general aviation is typically 9–16; sailplanes 25–50).",
    });
  }
  if (data.aspectRatio < 3 || data.aspectRatio > 35) {
    warnings.push({
      field: "aspectRatio",
      message:
        "Aspect ratio is outside the typical 3–35 range across crewed aircraft categories.",
    });
  }
  if (
    (resolvedPropulsion === "piston" || resolvedPropulsion === "turboprop") &&
    (data.propellerEfficiency < 0.5 || data.propellerEfficiency > 0.92)
  ) {
    warnings.push({
      field: "propellerEfficiency",
      message:
        "Propeller efficiency is outside the typical 0.50–0.92 cruise range.",
    });
  }

  return {
    ok: true,
    result: {
      aircraftType: data.aircraftType,
      propulsion: resolvedPropulsion,
      crewWeightLb,
      passengerWeightLb,
      baggageWeightLb,
      extraPayloadLb,
      usefulLoadLb,
      averageMtowLb,
      averageMtowKg,
      averageEmptyLb,
      averageFuelLb,
      wtoGuess,
      methods,
      solver,
    },
    warnings,
  };
}
