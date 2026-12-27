import { useCallback, useContext, useMemo, useState } from "react";
import { skipToken, useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { Link } from "react-router-dom";

import { getCalculationClient } from "../../api/client";
import type {
  AviationSensitivityMetric,
  AviationSensitivityRequest,
  AviationWeightMethod,
  SensitivityStepFraction,
} from "../../api/sensitivity";
import type { SrefSizingRequest } from "../../api/srefDesign";
import { SensitivityControls } from "../../components/sensitivity/SensitivityControls";
import {
  SensitivityReport,
  sensitivityTitle,
} from "../../components/sensitivity/SensitivityReport";
import { Blocked } from "../../components/sheet/Blocked";
import { SheetFrame, SheetShell } from "../../components/sheet/SheetFrame";
import type { Waiting } from "../../components/sheet/waiting";
import { srefSizingRequestSchema } from "../../compute/srefSizing";
import { formatFigure } from "../../compute/tornado";
import { getAircraftCategoryMeta } from "../../data/aircraftTypes";
import {
  aircraftTypeAtom,
  aspectRatioAtom,
  cargoPayloadLbAtom,
  cd0Atom,
  climbFractionAtom,
  clMaxAtom,
  committedStagesAtom,
  crewedPropulsionAtom,
  cruiseAltitudeFtAtom,
  cruiseFractionAtom,
  cruiseSfcAtom,
  cruiseSpeedKnotsAtom,
  designRangeKmAtom,
  engineCountAtom,
  ldMaxAtom,
  mtowLbAtom,
  oswaldEfficiencyAtom,
  passengerCountAtom,
  pilotCountAtom,
  powerLoadingAtom,
  propEfficiencyClimbAtom,
  propEfficiencyCruiseAtom,
  propEfficiencyTakeoffAtom,
  quantityStatusesAtom,
  rollingFrictionAtom,
  sharedNumericQuantity,
  stallSpeedKcasAtom,
  takeoffGearDragAtom,
  takeoffLiftCoefficientAtom,
  taxiFractionAtom,
  vmaxKnotsAtom,
  wingLoadingAtom,
} from "../../domain/atoms";
import { isUnmannedType } from "../../domain/projects";
import { DEFAULT_METHOD, isMethodName } from "../../domain/weightMethods";
import { usePersistentValue } from "../../hooks/usePersistentState";

const SREF_SOLVED_KEY = "kenya-one:sref:solved:v1";

const METRICS: {
  value: AviationSensitivityMetric;
  label: string;
  unit: string;
}[] = [
  { value: "takeoffWeightLb", label: "Takeoff weight", unit: "lb" },
  { value: "fuelWeightLb", label: "Fuel weight", unit: "lb" },
  { value: "requiredPowerHp", label: "Required power", unit: "hp" },
];

const MTOW_REQUIRED_QUANTITIES: readonly (readonly [string, string])[] = [
  ["mtowLb", "takeoff weight"],
  ["designRangeKm", "design range"],
  ["passengerCount", "passenger count"],
  ["pilotCount", "crew count"],
  ["propEfficiencyCruise", "cruise propeller efficiency"],
  ["cruiseFraction", "cruise weight fraction"],
  ["cargoPayloadLb", "cargo weight"],
];

/** A jet's fuel burn also depends on how fast it cruises. */
const JET_REQUIRED_QUANTITIES: readonly (readonly [string, string])[] = [
  ["cruiseSpeedKnots", "cruise speed"],
  ["cruiseSfc", "specific fuel consumption"],
];

/** Together these give the lift-to-drag ratio the weight depends on. */
const DRAG_REQUIRED_QUANTITIES: readonly (readonly [string, string])[] = [
  ["cd0", "zero-lift drag"],
  ["aspectRatio", "aspect ratio"],
  ["oswaldEfficiency", "Oswald efficiency"],
];

/** A gap wider than this means the mission changed since it was confirmed. */
const WEIGHT_DRIFT = 0.005;

const SREF_REQUIRED_QUANTITIES: readonly (readonly [string, string])[] = [
  ["clMax", "maximum lift coefficient"],
  ["stallSpeedKcas", "stall speed"],
  ["vmaxKnots", "maximum speed"],
  ["cd0", "zero-lift drag"],
  ["aspectRatio", "aspect ratio"],
  ["oswaldEfficiency", "Oswald efficiency"],
  ["powerLoading", "power loading"],
  ["engineCount", "engine count"],
];

/** One line with a link to the sheet that settles it. */
function SheetNote({
  before,
  path,
  sheet,
  after,
}: {
  before: string;
  path: string;
  sheet: string;
  after: string;
}) {
  const { href } = useContext(SheetShell);
  return (
    <p className="m-0 rounded-lg bg-attention-wash px-5 py-3 text-ink">
      {before}{" "}
      {href ? (
        <Link
          to={href(path)}
          className="font-semibold text-ink underline underline-offset-4"
        >
          {sheet}
        </Link>
      ) : (
        <span className="font-semibold">{sheet}</span>
      )}{" "}
      {after}
    </p>
  );
}

export default function RequirementSensitivity() {
  const [metric, setMetric] =
    useState<AviationSensitivityMetric>("takeoffWeightLb");
  const [stepFraction, setStepFraction] =
    useState<SensitivityStepFraction>(0.1);

  const aircraftType = useAtomValue(aircraftTypeAtom);
  const { electric } = useAtomValue(crewedPropulsionAtom);
  const { propulsion } = getAircraftCategoryMeta(aircraftType);
  const jet = propulsion === "jet";
  // The power limits are in horsepower, which only a propeller aircraft has.
  const propeller = !jet && propulsion !== "unpowered";
  const committed = useAtomValue(committedStagesAtom);
  const statuses = useAtomValue(quantityStatusesAtom);

  const [storedMethod] = usePersistentValue<string>(
    "kenya-one:mtow:primaryMethod",
    DEFAULT_METHOD
  );
  const method = (
    isMethodName(storedMethod) ? storedMethod : DEFAULT_METHOD
  ).toLowerCase() as AviationWeightMethod;

  // Used only once their confirmation status is verified.
  const mtowLb = useAtomValue(mtowLbAtom);
  const designRangeKm = useAtomValue(designRangeKmAtom);
  const pax = useAtomValue(passengerCountAtom);
  const crew = useAtomValue(pilotCountAtom);
  const cargoPayloadLb = useAtomValue(cargoPayloadLbAtom);
  const propEffCruise = useAtomValue(propEfficiencyCruiseAtom);
  const propEffClimb = useAtomValue(propEfficiencyClimbAtom);
  const propEffTakeoff = useAtomValue(propEfficiencyTakeoffAtom);
  const cruiseAltitudeFt = useAtomValue(cruiseAltitudeFtAtom);
  const cruiseSpeedKnots = useAtomValue(cruiseSpeedKnotsAtom);
  const cruiseSfc = useAtomValue(cruiseSfcAtom);
  const aspectRatio = useAtomValue(aspectRatioAtom);
  const cd0 = useAtomValue(cd0Atom);
  const oswaldEfficiency = useAtomValue(oswaldEfficiencyAtom);
  const ldMax = useAtomValue(ldMaxAtom);
  const clMax = useAtomValue(clMaxAtom);
  const stallSpeedKcas = useAtomValue(stallSpeedKcasAtom);
  const vmaxKnots = useAtomValue(vmaxKnotsAtom);
  const takeoffGearDrag = useAtomValue(takeoffGearDragAtom);
  const rollingFriction = useAtomValue(rollingFrictionAtom);
  const taxiFraction = useAtomValue(taxiFractionAtom);
  const climbFraction = useAtomValue(climbFractionAtom);
  const cruiseFraction = useAtomValue(cruiseFractionAtom);
  const wingLoading = useAtomValue(wingLoadingAtom);
  const powerLoading = useAtomValue(powerLoadingAtom);
  const engineCount = useAtomValue(engineCountAtom);
  const clTakeoff = useAtomValue(takeoffLiftCoefficientAtom);

  const [solvedSref] = usePersistentValue<SrefSizingRequest | null>(
    SREF_SOLVED_KEY,
    null
  );

  const isConfirmed = useCallback(
    (key: string) =>
      sharedNumericQuantity(statuses, key, 0).status === "confirmed",
    [statuses]
  );

  const mtowWaiting: Waiting[] = useMemo(() => {
    const items: Waiting[] = [];
    if (!committed.mtow) {
      items.push({ path: "mtow", need: "your confirmation of takeoff weight" });
    }
    [
      ...MTOW_REQUIRED_QUANTITIES,
      ...(jet ? JET_REQUIRED_QUANTITIES : []),
    ].forEach(([key, need]) => {
      if (!isConfirmed(key)) items.push({ path: "mtow", need });
    });
    DRAG_REQUIRED_QUANTITIES.forEach(([key, need]) => {
      if (!isConfirmed(key)) items.push({ path: "sref", need });
    });
    return items;
  }, [committed.mtow, jet, isConfirmed]);

  const confirmedSref: SrefSizingRequest | undefined = useMemo(() => {
    if (!propeller || !committed.sref) return undefined;
    if (SREF_REQUIRED_QUANTITIES.some(([key]) => !isConfirmed(key))) {
      return undefined;
    }

    if (!solvedSref) return undefined;

    const candidate: SrefSizingRequest = {
      atmosphere: {
        altitude_ft: cruiseAltitudeFt,
        service_ceiling_ft: solvedSref.atmosphere.service_ceiling_ft,
      },
      requirements: {
        cl_max: clMax,
        stall_speed_kcas: stallSpeedKcas,
        vmax_knots: vmaxKnots,
        takeoff_run_ft: solvedSref.requirements.takeoff_run_ft,
        rate_of_climb_fpm: solvedSref.requirements.rate_of_climb_fpm,
        ceiling_rate_of_climb_fpm:
          solvedSref.requirements.ceiling_rate_of_climb_fpm,
      },
      aerodynamics: {
        cd0,
        aspect_ratio: aspectRatio,
        oswald_efficiency: oswaldEfficiency,
        induced_drag_factor_override: null,
        ld_max: ldMax,
        prop_efficiency_cruise: propEffCruise,
        prop_efficiency_climb: propEffClimb,
        prop_efficiency_takeoff: propEffTakeoff,
        cl_takeoff: clTakeoff,
        takeoff_speed_knots: solvedSref.aerodynamics.takeoff_speed_knots,
        takeoff_gear_drag: takeoffGearDrag,
        rolling_friction: rollingFriction,
      },
      weights: {
        design_weight_lb: mtowLb,
        taxi_fraction: taxiFraction,
        climb_fraction: climbFraction,
        cruise_fraction: cruiseFraction,
        cruise_speed_knots: cruiseSpeedKnots,
      },
      design_point: {
        wing_loading_lb_per_ft2: wingLoading,
        power_loading_lb_per_hp: powerLoading,
        engine_count: engineCount,
      },
    };

    const parsed = srefSizingRequestSchema.safeParse(candidate);
    return parsed.success ? parsed.data : undefined;
  }, [
    propeller,
    committed.sref,
    solvedSref,
    isConfirmed,
    cruiseAltitudeFt,
    clMax,
    stallSpeedKcas,
    vmaxKnots,
    cd0,
    aspectRatio,
    oswaldEfficiency,
    ldMax,
    propEffCruise,
    propEffClimb,
    propEffTakeoff,
    clTakeoff,
    takeoffGearDrag,
    rollingFriction,
    mtowLb,
    taxiFraction,
    climbFraction,
    cruiseFraction,
    cruiseSpeedKnots,
    wingLoading,
    powerLoading,
    engineCount,
  ]);

  const srefWaiting: Waiting[] = useMemo(() => {
    if (!propeller || confirmedSref) return [];
    const items: Waiting[] = [];
    if (!committed.sref) {
      items.push({
        path: "sref",
        need: "your confirmation of wing area",
      });
    } else {
      items.push({
        path: "sref",
        need: "takeoff run, rate of climb and design point",
      });
    }
    return items;
  }, [propeller, committed.sref, confirmedSref]);

  const unmanned = isUnmannedType(aircraftType);
  const unsupportedMode = unmanned || electric;

  const request: AviationSensitivityRequest | null = useMemo(() => {
    if (unsupportedMode || mtowWaiting.length > 0) return null;
    return {
      mtow: {
        aircraft_type: aircraftType,
        altitude: cruiseAltitudeFt,
        pax,
        crew,
        payloadLb: cargoPayloadLb,
        range: designRangeKm,
        propellerEfficiency: propEffCruise,
        ...(isConfirmed("cruiseSpeedKnots") ? { cruiseSpeedKnots } : {}),
        ...(jet ? { sfc: cruiseSfc } : {}),
        aspectRatio,
        cd0,
        oswaldEfficiency,
        ldMax,
        method,
      },
      ...(confirmedSref ? { sref: confirmedSref } : {}),
      stepFraction,
    };
  }, [
    unsupportedMode,
    mtowWaiting.length,
    aircraftType,
    jet,
    cruiseAltitudeFt,
    pax,
    crew,
    cargoPayloadLb,
    designRangeKm,
    propEffCruise,
    cruiseSpeedKnots,
    cruiseSfc,
    aspectRatio,
    cd0,
    oswaldEfficiency,
    ldMax,
    method,
    confirmedSref,
    stepFraction,
    isConfirmed,
  ]);

  const query = useQuery({
    queryKey: ["aviation-sensitivity", request],
    queryFn: request
      ? () => getCalculationClient().aviationSensitivity(request)
      : skipToken,
    staleTime: Infinity,
    retry: false,
  });
  const { data } = query;
  const shown = METRICS.filter(
    ({ value }) =>
      value !== "requiredPowerHp" || data?.baseline.requiredPowerHp != null
  );
  const active = shown.some(({ value }) => value === metric)
    ? metric
    : "takeoffWeightLb";
  const series = data ? data.metrics[active] : null;
  const weightDrifted =
    data !== undefined &&
    Math.abs(data.baseline.takeoffWeightLb - mtowLb) > WEIGHT_DRIFT * mtowLb;

  if (unsupportedMode)
    return (
      <SheetFrame title="Requirement costs" results={[]}>
        <SheetNote
          before={
            unmanned
              ? "Unmanned aircraft are not covered. Change the type on"
              : "Electric aircraft are not covered. Change propulsion on"
          }
          path="mtow"
          sheet="Takeoff weight"
          after="to continue."
        />
      </SheetFrame>
    );

  return (
    <SheetFrame
      title={sensitivityTitle(series)}
      results={METRICS.filter(
        ({ value }) => propeller || value !== "requiredPowerHp"
      ).map(({ value, label, unit }) => {
        const figure = data?.baseline[value] ?? null;
        return {
          label,
          value: figure === null ? null : `${formatFigure(figure)} ${unit}`,
        };
      })}
      beforeEntries={
        data ? (
          <SensitivityControls
            metrics={shown}
            metric={active}
            onMetric={setMetric}
            metricHint={{
              body: "Fuel weight includes reserves. Required power is the least that meets takeoff, climb, ceiling and top speed at your wing loading.",
            }}
            step={stepFraction}
            onStep={setStepFraction}
            stepHint={{
              body: "Each requirement moves by this much alone, and the weight and power are worked out again. Wing loading stays the same.",
            }}
          />
        ) : null
      }
    >
      {request ? null : <Blocked waiting={[...mtowWaiting, ...srefWaiting]} />}
      {query.isError ? (
        <p
          role="alert"
          className="m-0 rounded-lg bg-accent-wash px-5 py-3 text-accent-dark"
        >
          {query.error.message}
        </p>
      ) : null}
      {data && srefWaiting.length ? (
        <SheetNote
          before="Confirm"
          path="sref"
          sheet="Wing area"
          after="to see required power and limits."
        />
      ) : null}
      {weightDrifted ? (
        <SheetNote
          before={`Your inputs no longer give ${formatFigure(mtowLb)} lb. Confirm`}
          path="mtow"
          sheet="Takeoff weight"
          after="again."
        />
      ) : null}
      {data && series ? (
        <SensitivityReport
          cards={data.costCards}
          series={series}
          diagnosis={data.diagnosis}
          stepFraction={stepFraction}
        />
      ) : null}
      {request && request.mtow.pax === 0 && request.mtow.payloadLb === 0 ? (
        <p className="m-0">Payload is zero, so it is not tested.</p>
      ) : null}
    </SheetFrame>
  );
}
