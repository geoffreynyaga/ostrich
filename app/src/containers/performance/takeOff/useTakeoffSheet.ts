import { useAtom, useAtomValue } from "jotai";
import { useMemo, useState } from "react";

import { upstreamWaiting, type Waiting } from "../../../components/sheet/waiting";
import {
  aircraftTypeAtom,
  aspectRatioAtom,
  cd0Atom,
  cdTakeoffAtom,
  takeoffGearDragAtom,
  inducedDragFactorAtom,
  clMaxAtom,
  committedStagesAtom,
  cruiseSpeedKnotsAtom,
  engineCountAtom,
  hubDiameterRatioAtom,
  installedPowerBhpAtom,
  mtowLbAtom,
  oswaldEfficiencyAtom,
  powerPerEngineHpAtom,
  propellerDiameterFtAtom,
  propEfficiencyCruiseAtom,
  propEfficiencyTakeoffAtom,
  quantityStatusesAtom,
  rollingFrictionAtom,
  SelectedEngine,
  selectedEngineAtom,
  sharedNumericQuantity,
  stallSpeedKcasAtom,
  takeoffObstacleFtAtom,
  vmaxKnotsAtom,
  wingAreaM2Atom,
  wingIncidenceDegAtom,
  wingLiftSlopePerRadAtom,
  zeroLiftAlphaDegAtom,
} from "../../../domain/atoms";
import { isJetCategory } from "../../../data/aircraftTypes";
import { obstacleHeightFor } from "../../../domain/missionStart";
import { SEA_LEVEL_DENSITY_SLUG_FT3 } from "../../../domain/constants";
import { usePersistentState } from "../../../hooks/usePersistentState";
import {
  estimatePropellerDiameter,
  PropellerDiameterEstimate,
  threeBladeDiameterFt,
  TYPICAL_HUB_RATIO,
} from "../../../domain/propellerSizing";
import { TakeoffInputs, takeoffEntrySchemas } from "./takeoffSchema";

export type EntryField =
  | "propellerDiameterFt"
  | "hubDiameterRatio"
  | "propEfficiencyMax"
  | "rollingCl"
  | "propEfficiencyRapid"
  | "obstacleHeightFt";

type LocalField = Exclude<
  EntryField,
  | "propellerDiameterFt"
  | "hubDiameterRatio"
>;

/** Null until someone confirms the estimate or types a value. */
const ENTRY_DEFAULTS: Record<LocalField, number | null> = {
  propEfficiencyMax: null,
  rollingCl: null,
  propEfficiencyRapid: null,
  obstacleHeightFt: null,
};

const ENTRY_KEY = "kenya-one:takeoff:entry:v2";
const SECTIONS_KEY = "kenya-one:takeoff:sections:v2";

const SECTION_DEFAULTS = {
  propeller: true,
  run: false,
  carried: false,
};

export type SectionKey = keyof typeof SECTION_DEFAULTS;

export interface TakeoffSheet {
  inputs: TakeoffInputs;
  engine: SelectedEngine | null;
  propellerDiameterEstimate: PropellerDiameterEstimate | null;
  /** Power behind the diameter estimate until an engine is chosen, hp. */
  requiredPowerPerEngineHp: number;
  upstreamResolved: { mtow: boolean; sref: boolean };
  /** What other sheets still owe this one. */
  waiting: Waiting[];
  entryText: (field: EntryField) => string;
  entryError: (field: EntryField) => string | null;
  setEntry: (field: EntryField, value: string) => void;
  openSections: Record<SectionKey, boolean>;
  toggleSection: (key: SectionKey, open: boolean) => void;
  reset: () => void;
}

export function useTakeoffSheet(): TakeoffSheet {
  const maxRatedPowerBhp = useAtomValue(installedPowerBhpAtom);
  const engineCount = useAtomValue(engineCountAtom);
  const aircraftType = useAtomValue(aircraftTypeAtom);
  const requiredPowerPerEngineHp = useAtomValue(powerPerEngineHpAtom);
  const wingIncidenceDeg = useAtomValue(wingIncidenceDegAtom);
  const zeroLiftAlphaDeg = useAtomValue(zeroLiftAlphaDegAtom);
  const wingLiftSlopePerRad = useAtomValue(wingLiftSlopePerRadAtom);
  const oswaldEfficiency = useAtomValue(oswaldEfficiencyAtom);
  const cdMin = useAtomValue(cd0Atom);
  const aspectRatio = useAtomValue(aspectRatioAtom);
  const mtowLb = useAtomValue(mtowLbAtom);
  const wingAreaM2 = useAtomValue(wingAreaM2Atom);
  const clMax = useAtomValue(clMaxAtom);
  const stallSpeedKcas = useAtomValue(stallSpeedKcasAtom);
  const cruiseSpeedKcas = useAtomValue(cruiseSpeedKnotsAtom);
  const maxSpeedKcas = useAtomValue(vmaxKnotsAtom);
  const groundFrictionCoefficient = useAtomValue(rollingFrictionAtom);
  const cdTakeoff = useAtomValue(cdTakeoffAtom);
  const induced = useAtomValue(inducedDragFactorAtom);
  const gearDrag = useAtomValue(takeoffGearDragAtom);
  const [propellerDiameterFt, setPropellerDiameterFt] = useAtom(
    propellerDiameterFtAtom
  );
  const [hubDiameterRatio, setHubDiameterRatio] = useAtom(hubDiameterRatioAtom);
  const [obstacleFt, setObstacleFt] = useAtom(takeoffObstacleFtAtom);
  const propEfficiencyCruise = useAtomValue(propEfficiencyCruiseAtom);
  const propEfficiencyTakeoff = useAtomValue(propEfficiencyTakeoffAtom);
  const engine = useAtomValue(selectedEngineAtom);
  const committedStages = useAtomValue(committedStagesAtom);
  const quantityStatuses = useAtomValue(quantityStatusesAtom);

  const [entry, setEntryState, resetEntry] = usePersistentState<
    Record<LocalField, number | null>
  >(ENTRY_KEY, ENTRY_DEFAULTS);
  const [drafts, setDrafts] = useState<Partial<Record<EntryField, string>>>({});
  const [openSections, setOpenSections, resetSections] = usePersistentState<
    Record<SectionKey, boolean>
  >(SECTIONS_KEY, SECTION_DEFAULTS);

  const speedStatus = sharedNumericQuantity(
    quantityStatuses,
    "vmaxKnots",
    maxSpeedKcas
  ).status;
  const jet = isJetCategory(aircraftType);
  const propellerDiameterEstimate = engine && engine.ratedHp > 0 && !jet
    ? estimatePropellerDiameter({
        ratedPowerBhp: engine.ratedHp,
        ratedRpm: engine.rpm,
        forwardSpeedKtas:
          speedStatus === "confirmed" ? maxSpeedKcas : undefined,
      })
    : null;
  const estimatedDiameterFt =
    propellerDiameterEstimate?.threeBladeFt ??
    (!engine && !jet && requiredPowerPerEngineHp > 0
      ? threeBladeDiameterFt(requiredPowerPerEngineHp)
      : null);
  const estimates: Record<EntryField, number | null> = {
    propellerDiameterFt: estimatedDiameterFt,
    hubDiameterRatio: TYPICAL_HUB_RATIO,
    propEfficiencyMax: propEfficiencyCruise,
    propEfficiencyRapid: propEfficiencyTakeoff,
    rollingCl:
      (wingLiftSlopePerRad * (wingIncidenceDeg - zeroLiftAlphaDeg) * Math.PI) /
      180,
    obstacleHeightFt: obstacleHeightFor(aircraftType),
  };
  const chosen: Record<EntryField, number | null> = {
    ...entry,
    obstacleHeightFt: obstacleFt ?? entry.obstacleHeightFt,
    propellerDiameterFt:
      quantityStatuses.propellerDiameterFt === "confirmed"
        ? propellerDiameterFt
        : null,
    hubDiameterRatio:
      quantityStatuses.hubDiameterRatio === "confirmed"
        ? hubDiameterRatio
        : null,
  };
  const isChosen = (field: EntryField) =>
    chosen[field] !== null && !validateEntry(field, String(chosen[field]));
  const resolve = (field: EntryField) => {
    if (isChosen(field)) return chosen[field] ?? NaN;
    const estimate = estimates[field];
    return estimate === null ? NaN : Number(estimate.toFixed(2));
  };
  const effectivePropellerDiameterFt = resolve("propellerDiameterFt");
  const effectiveHubDiameterRatio = resolve("hubDiameterRatio");
  const propEfficiencyMax = resolve("propEfficiencyMax");
  const propEfficiencyRapid = resolve("propEfficiencyRapid");
  const rollingCl = resolve("rollingCl");
  const obstacleHeightFt = resolve("obstacleHeightFt");

  const inputs = useMemo<TakeoffInputs>(
    () => ({
      propEfficiencyMax,
      propEfficiencyRapid,
      rollingCl,
      obstacleHeightFt,
      rollingCd: cdMin + gearDrag + induced * rollingCl ** 2,
      propellerDiameterFt: effectivePropellerDiameterFt,
      hubDiameterRatio: effectiveHubDiameterRatio,
      propEfficiencyCruise,
      propEfficiencyTakeoff,
      maxRatedPowerBhp,
      cruiseSpeedKcas,
      maxSpeedKcas,
      engineCount,
      oswaldEfficiency,
      cdMin,
      aspectRatio,
      mtowLb,
      wingAreaM2,
      clMax,
      stallSpeedKcas,
      groundFrictionCoefficient,
      cdTakeoff,
      seaLevelDensity: SEA_LEVEL_DENSITY_SLUG_FT3,
    }),
    [
      propEfficiencyMax,
      propEfficiencyRapid,
      rollingCl,
      obstacleHeightFt,
      gearDrag,
      induced,
      effectivePropellerDiameterFt,
      effectiveHubDiameterRatio,
      propEfficiencyCruise,
      propEfficiencyTakeoff,
      maxRatedPowerBhp,
      cruiseSpeedKcas,
      maxSpeedKcas,
      engineCount,
      oswaldEfficiency,
      cdMin,
      aspectRatio,
      mtowLb,
      wingAreaM2,
      clMax,
      stallSpeedKcas,
      groundFrictionCoefficient,
      cdTakeoff,
    ]
  );

  const entryText = (field: EntryField) =>
    drafts[field] ??
    (Number.isFinite(inputs[field]) ? String(inputs[field]) : "");

  return {
    inputs,
    engine,
    propellerDiameterEstimate,
    requiredPowerPerEngineHp,
    upstreamResolved: {
      mtow: committedStages.mtow,
      sref: committedStages.sref && engine !== null,
    },
    waiting: upstreamWaiting({
      committed: committedStages,
      engine,
      stages: ["mtow", "sref"],
      statuses: quantityStatuses,
      quantities: [
        ["mtowLb", "Maximum takeoff weight"],
        ["clMax", "Maximum lift coefficient"],
        ["stallSpeedKcas", "Stall speed"],
        ["aspectRatio", "Aspect ratio"],
        ["vmaxKnots", "Maximum speed"],
        ["cruiseSpeedKnots", "Cruise speed"],
        ["propEfficiencyCruise", "Cruise propeller efficiency"],
        ["propEfficiencyTakeoff", "Propeller efficiency on the run"],
        ["engineCount", "Engine count"],
        ["oswaldEfficiency", "Span efficiency"],
        ["cd0", "Minimum drag coefficient"],
        ["rollingFriction", "Rolling friction"],
        ["takeoffGearDrag", "Takeoff gear drag"],
      ],
    }),
    entryText,
    entryError: (field) =>
      validateEntry(field, entryText(field)) ??
      (isChosen(field) ? null : "Confirm or replace this estimate."),
    setEntry: (field, raw) => {
      setDrafts((current) => ({ ...current, [field]: raw }));
      if (validateEntry(field, raw)) return;
      const value = Number(raw);
      if (field === "propellerDiameterFt") {
        setPropellerDiameterFt(value);
        return;
      }
      if (field === "hubDiameterRatio") {
        setHubDiameterRatio(value);
        return;
      }
      if (field === "obstacleHeightFt") {
        setObstacleFt(value);
        return;
      }
      setEntryState((current) => ({ ...current, [field]: value }));
    },
    openSections,
    toggleSection: (key, open) =>
      setOpenSections((current) =>
        current[key] === open ? current : { ...current, [key]: open }
      ),
    reset: () => {
      resetEntry();
      setObstacleFt(null);
      resetSections();
      setDrafts({});
    },
  };
}

function validateEntry(field: EntryField, raw: string): string | null {
  const parsed = takeoffEntrySchemas[field].safeParse(raw);
  return parsed.success ? null : parsed.error.issues[0]?.message ?? "Enter a value.";
}
