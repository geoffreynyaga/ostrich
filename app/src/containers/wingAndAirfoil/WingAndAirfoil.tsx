/*
 * Sheet 06 — Wing & Airfoil. Planform, flow conditions, 3-D corrections and
 * the four span-efficiency estimates, all from aerofoilCompute.
 */
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { Fragment, useContext, useMemo } from "react";
import { Link } from "react-router-dom";

import {
  cd0Atom,
  cruiseAltitudeFtAtom,
  cruiseSpeedKnotsAtom,
  fuselageDiameterMAtom,
  mtowLbAtom,
  oswaldEfficiencyAtom,
  quantityStatusesAtom,
  resetQuantitiesAtom,
  sectionMomentCoefficientAtom,
  stallSpeedKcasAtom,
  sweepQuarterChordDegAtom,
  taperRatioAtom,
  thicknessToChordAtom,
  wingDihedralDegAtom,
  wingIncidenceDegAtom,
  wingMaxThicknessStationAtom,
  wingSectionNameAtom,
  wingTwistDegAtom,
  zeroLiftAlphaDegAtom,
} from "../../domain/atoms";
import { TUNNEL_SECTIONS } from "../../data/airfoils";
import { M_PER_FT, MAX_ISA_ALTITUDE_FT } from "../../domain/constants";
import { layoutInputsAtom, resolvedPlanformAtom } from "../../domain/layoutInputs";
import { usePersistentState } from "../../hooks/usePersistentState";
import { NumberEntry, ResetButton } from "../../components/sheet/EntryRow";
import type { HintSpec } from "../../components/sheet/Hint";
import { InputSection } from "../../components/sheet/InputSection";
import { listOf } from "../../components/sheet/listOf";
import { Notes, Panel } from "../../components/sheet/Panel";
import { CarriedList } from "../../components/sheet/SheetEntry";
import {
  Attention,
  SheetFrame,
  SheetShell,
} from "../../components/sheet/SheetFrame";
import {
  StageCommitBar,
  useStageCommit,
} from "../../components/sheet/StageCommit";
import { ValueRow } from "../../components/sheet/ValueRow";
import {
  aerofoil,
  AerofoilInputs,
  aerofoilWarnings,
  aviationCruiseConditions,
} from "./aerofoilCompute";
import { WORKBOOK_INPUTS } from "./aerofoilFixture";
import AirfoilPicker, {
  AIRFOIL_SEARCH_ID,
  AirfoilSelection,
} from "./AirfoilPicker";
import WingPlanform from "./WingPlanform";

const nf = (value: number, digits = 3) => {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value);
};

const millions = (value: number) => `${nf(value / 1e6, 2)} × 10⁶`;

interface EntrySpec extends HintSpec {
  field: keyof AerofoilInputs;
  unit?: string;
}

const PLANFORM_FIELDS: EntrySpec[] = [
  { field: "taperRatio", label: "Taper ratio", cell: "B5", body: "Tip chord over root chord. Drives the root and tip chords, the mean-chord station, and the span efficiency.", typical: "0.4 to 0.5 is usual for a light twin." },
  { field: "dihedralDeg", label: "Dihedral", unit: "deg", cell: "B10", body: "Upward angle of the wing from root to tip. Buys lateral stability; not used by the equations on this sheet." },
  { field: "twistDeg", label: "Twist", unit: "deg", cell: "B11", body: "Washout, negative when the tip is at lower incidence. Keeps the tip flying when the root stalls." },
  { field: "sweepQuarterDeg", label: "Quarter-chord sweep", unit: "deg", cell: "B12", body: "Sweep of the quarter-chord line. Raymer's wing weight and the Polhamus slope both read it." },
  { field: "sweepLeadingEdgeDeg", label: "Leading edge sweep", unit: "deg", cell: "B13", body: "Sweep of the leading edge. Sets the leading edge suction and the swept-wing span efficiency." },
  { field: "sweepHalfDeg", label: "Half-chord sweep", unit: "deg", cell: "B14", body: "Sweep of the half-chord line. The Polhamus lift slope and the Brandt span efficiency both use it." },
  { field: "incidenceDeg", label: "Incidence", unit: "deg", cell: "B15", body: "Angle the wing is rigged at relative to the fuselage datum." },
];

const SECTION_FIELDS: EntrySpec[] = [
  { field: "sectionLiftSlopePerDeg", label: "Lift slope", unit: "per deg", cell: "B22", body: "Lift-curve slope of the airfoil on its own, from the tunnel data. Multiplied by 57.3 to get the per-radian value the 3-D corrections use.", typical: "About 0.1 per degree for a conventional section." },
  { field: "zeroLiftAlphaDeg", label: "Zero-lift angle", unit: "deg", cell: "B24", body: "Angle of attack at which the section makes no lift. Sets the wing's lift at zero incidence." },
  { field: "sectionMomentSlope", label: "Pitching moment", cell: "B28", body: "Two-dimensional pitching-moment slope. Scaled to the wing and read by the structural sheet for the torsion." },
  { field: "thicknessToChord", label: "Thickness ratio", cell: "B32", body: "Maximum thickness over chord. Drives Raymer's wing weight, the drag form factor and the structural depth.", typical: "0.12 is a common compromise on a light aircraft." },
  { field: "clmaxAtRe3M", label: "CL max at Reynolds 3 million", cell: "I4", body: "Section maximum lift at Reynolds 3 million, from the tunnel table. Read at the tip end of the interpolation.", cite: "NACA R-824" },
  { field: "clmaxAtRe6M", label: "CL max at Reynolds 6 million", cell: "I5", body: "Section maximum lift at Reynolds 6 million. The interpolation starts here and works out toward the mean-chord station.", cite: "NACA R-824" },
];

const CL_MAX_FIELDS: (keyof AerofoilInputs)[] = ["clmaxAtRe3M", "clmaxAtRe6M"];
/** What every airfoil settles. CL max is apart, because it has to be measured. */
const AIRFOIL_FIELDS = SECTION_FIELDS.map(({ field }) => field).filter(
  (field) => !CL_MAX_FIELDS.includes(field)
);

const CARRIED_FIELDS: EntrySpec[] = [
  { field: "wingAreaM2", label: "Wing area", unit: "m²", cell: "H80", origin: "SHEET 02", body: "Reference area from the matching plot. With aspect ratio it fixes the span and every chord on this sheet." },
  { field: "aspectRatio", label: "Aspect ratio", cell: "B17", origin: "SHEET 02", body: "Span squared over area. The single strongest lever on induced drag and on the 3-D lift slope." },
  { field: "stallSpeedKcas", label: "Stall speed", unit: "kt", cell: "B11", origin: "SHEET 02", body: "One-g stall speed. Sets the Reynolds numbers the airfoil data has to be read at." },
  { field: "cd0", label: "CD0", cell: "B15", origin: "SHEET 02", body: "Parasite drag coefficient. Only the Douglas span-efficiency method reads it." },
  { field: "mtowLb", label: "Takeoff weight", unit: "lb", cell: "I32", origin: "SHEET 01", body: "Design gross weight, used for the clean stall speed." },
  { field: "fuselageWidthFt", label: "Fuselage width", unit: "ft", cell: "S9", origin: "SHEET 04", body: "The Douglas method penalises span efficiency for the span the fuselage occupies." },
  { field: "liftoffSpeedKt", label: "Liftoff speed", unit: "kt", cell: "S26", origin: "TAKE-OFF WB", body: "Liftoff speed, for the takeoff Reynolds number." },
  { field: "cruiseSpeedKt", label: "Cruise speed", unit: "kt", cell: "B11", origin: "CRUISE WB", body: "Cruise speed, for the cruise Reynolds number." },
];

/*
 * The shared quantities this sheet owns. Confirming the sheet confirms them,
 * so a reader who agrees with the values on screen can say so without having
 * to retype them.
 */
const OWNED_QUANTITIES = [
  "taperRatio",
  "sectionMomentCoefficient",
  "wingMaxThicknessStation",
];

interface ViewState {
  inputs: AerofoilInputs;
  openSections: string[];
  /** The catalogue section the 2-D coefficients were taken from, if any. */
  sectionName: string | null;
  /** Airfoil entries a person settled. Absent on a sheet saved before this. */
  sectionEntered?: (keyof AerofoilInputs)[];
}

const DEFAULT_VIEW: ViewState = {
  inputs: WORKBOOK_INPUTS,
  openSections: ["planform"],
  sectionName: null,
};

/** The airfoil entries a sheet saved without a record of them had settled. */
function enteredBefore(sectionName: string | null, inputs: AerofoilInputs) {
  const tested = TUNNEL_SECTIONS.some(({ name }) => name === sectionName);
  return SECTION_FIELDS.map(({ field }) => field).filter(
    (field) =>
      tested ||
      (sectionName !== null && AIRFOIL_FIELDS.includes(field)) ||
      inputs[field] !== DEFAULT_VIEW.inputs[field]
  );
}

function goToAirfoils() {
  const search = document.getElementById(AIRFOIL_SEARCH_ID);
  search?.scrollIntoView({ block: "center" });
  search?.focus({ preventScroll: true });
}

interface PanelRow {
  label: string;
  /** Null while the airfoil values behind it are missing. */
  value: string | null;
  hint: Omit<HintSpec, "label">;
}

function Readouts({
  title,
  rows,
  waiting,
}: {
  title: string;
  rows: PanelRow[];
  /** Names the missing results and what they need. */
  waiting?: string | null;
}) {
  return (
    <Panel title={title} className="self-start">
      {waiting ? <p className="m-0 pb-2">{waiting}</p> : null}
      <dl className="m-0">
        {rows.filter(({ value }) => value !== null).map((row) => (
          <ValueRow
            hint={row.hint}
            id={`aero-${title}-${row.label}`.replace(/\W+/g, "-")}
            key={row.label}
            label={row.label}
            value={row.value}
          />
        ))}
      </dl>
    </Panel>
  );
}

export default function WingAndAirfoil() {
  const [view, setView] = usePersistentState<ViewState>(
    "kenya-one:aerofoil:view",
    DEFAULT_VIEW
  );
  const { confirmed, withdraw } = useStageCommit("wingAndAirfoil");

  /*
   * Two of this sheet's entries are read by other sheets — the aileron and the
   * detailed weights take the taper ratio, and Cruise takes the section moment
   * slope — so they are held in the shared quantities rather than in this
   * sheet's own view state. They used to live here alone, which meant nothing
   * ever published them and Cruise blocked forever on "confirm it in its
   * owning stage". Writing one is what marks it decided.
   */
  const [taperRatio, setTaperRatio] = useAtom(taperRatioAtom);
  const [sectionMomentSlope, setSectionMomentSlope] = useAtom(
    sectionMomentCoefficientAtom
  );
  // The picker shows (x/c)m for the chosen section; the drag build-up needs it.
  const setMaxThicknessStation = useSetAtom(wingMaxThicknessStationAtom);

  const [sharedSection, setSectionName] = useAtom(wingSectionNameAtom);
  const { href } = useContext(SheetShell);
  const statuses = useAtomValue(quantityStatusesAtom);
  const planform = useAtomValue(resolvedPlanformAtom);
  const { wFuselageFt } = useAtomValue(layoutInputsAtom);
  const mtowLb = useAtomValue(mtowLbAtom);
  const stallSpeedKcas = useAtomValue(stallSpeedKcasAtom);
  const cd0 = useAtomValue(cd0Atom);
  const cruiseSpeedKt = useAtomValue(cruiseSpeedKnotsAtom);
  const cruiseAltitudeFt = useAtomValue(cruiseAltitudeFtAtom);
  const fuselageDiameterM = useAtomValue(fuselageDiameterMAtom);
  const [dihedral, setDihedral] = useAtom(wingDihedralDegAtom);
  const [twist, setTwist] = useAtom(wingTwistDegAtom);
  const setIncidence = useSetAtom(wingIncidenceDegAtom);
  const setZeroLift = useSetAtom(zeroLiftAlphaDegAtom);
  const setSweep = useSetAtom(sweepQuarterChordDegAtom);
  const setThickness = useSetAtom(thicknessToChordAtom);
  const setOswald = useSetAtom(oswaldEfficiencyAtom);
  const resetQuantities = useSetAtom(resetQuantitiesAtom);
  const inputs = useMemo<AerofoilInputs>(
    () => ({
      ...view.inputs,
      taperRatio,
      sectionMomentSlope,
      wingAreaM2: planform?.area ?? view.inputs.wingAreaM2,
      aspectRatio: planform?.aspect ?? view.inputs.aspectRatio,
      mtowLb,
      stallSpeedKcas,
      cd0,
      cruiseSpeedKt,
      liftoffSpeedKt: stallSpeedKcas * 1.1,
      fuselageWidthFt: wFuselageFt ?? fuselageDiameterM / M_PER_FT,
      dihedralDeg: dihedral ?? view.inputs.dihedralDeg,
      twistDeg: twist ?? view.inputs.twistDeg,
    }),
    [
      cd0,
      cruiseSpeedKt,
      dihedral,
      fuselageDiameterM,
      mtowLb,
      planform,
      sectionMomentSlope,
      stallSpeedKcas,
      taperRatio,
      twist,
      view.inputs,
      wFuselageFt,
    ]
  );

  const entered =
    view.sectionEntered ?? enteredBefore(view.sectionName, inputs);
  const hasAirfoil = AIRFOIL_FIELDS.every((field) => entered.includes(field));
  const hasClMax =
    hasAirfoil && CL_MAX_FIELDS.every((field) => entered.includes(field));
  const requested = sharedSection === view.sectionName ? null : sharedSection;

  const result = useMemo(() => aerofoil(inputs), [inputs]);
  const warnings = useMemo(
    () => aerofoilWarnings(inputs, result),
    [inputs, result]
  );
  const aviationCruise = useMemo(
    () =>
      aviationCruiseConditions({
        statuses,
        planform,
        taperRatio,
        cruiseSpeedKt,
        cruiseAltitudeFt,
      }),
    [statuses, planform, taperRatio, cruiseSpeedKt, cruiseAltitudeFt]
  );

  const missingCruiseNotice = aviationCruise.missing ? (
    <p className="m-0 mb-2 text-accent-dark">
      Confirm {listOf(aviationCruise.missing.quantities)} on{" "}
      {aviationCruise.missing.sheets.map((sheet, index, list) => {
        let sep = "";
        if (index > 0) sep = index === list.length - 1 ? " or " : ", ";
        return (
          <Fragment key={sheet.path}>
            {sep}
            {href ? (
              <Link
                className="underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink"
                to={href(sheet.path)}
              >
                {sheet.label}
              </Link>
            ) : (
              <span className="font-medium">{sheet.label}</span>
            )}
          </Fragment>
        );
      })}
      .
      {aviationCruise.missing.outOfAtmosphereRange
        ? ` Altitude limit: 0 to ${MAX_ISA_ALTITUDE_FT.toLocaleString("en-US")} ft.`
        : ""}
    </p>
  ) : undefined;

  function publishPlanform() {
    setSectionName(view.sectionName);
    setDihedral(inputs.dihedralDeg);
    setTwist(inputs.twistDeg);
    setIncidence(inputs.incidenceDeg);
    setZeroLift(inputs.zeroLiftAlphaDeg);
    setSweep(inputs.sweepQuarterDeg);
    setThickness(inputs.thicknessToChord);
    if (
      Number.isFinite(result.oswald.average) &&
      result.oswald.average > 0 &&
      result.oswald.average <= 1
    ) {
      setOswald(result.oswald.average);
    }
  }

  const applySection = (selection: AirfoilSelection, name: string) => {
    withdraw();
    setSectionMomentSlope(selection.sectionMomentSlope);
    setMaxThicknessStation(selection.maxThicknessStation);
    setThickness(selection.thicknessToChord);
    setSectionName(name);
    setView((current) => ({
      ...current,
      sectionName: name,
      sectionEntered: [
        ...AIRFOIL_FIELDS,
        ...CL_MAX_FIELDS.filter(
          (field) => selection[field as keyof AirfoilSelection] !== undefined
        ),
      ],
      inputs: {
        ...current.inputs,
        sectionLiftSlopePerDeg: selection.sectionLiftSlopePerDeg,
        zeroLiftAlphaDeg: selection.zeroLiftAlphaDeg,
        thicknessToChord: selection.thicknessToChord,
        // The workbook keeps the tail's (x/c)m separately; this is the wing's.
        ...(selection.clmaxAtRe3M === undefined
          ? {}
          : { clmaxAtRe3M: selection.clmaxAtRe3M }),
        ...(selection.clmaxAtRe6M === undefined
          ? {}
          : { clmaxAtRe6M: selection.clmaxAtRe6M }),
      },
    }));
  };

  const setField = (field: keyof AerofoilInputs, next: number) => {
    withdraw();
    if (field === "dihedralDeg") return setDihedral(next);
    if (field === "twistDeg") return setTwist(next);
    if (field === "incidenceDeg") setIncidence(next);
    if (field === "sweepQuarterDeg") setSweep(next);
    if (field === "thicknessToChord") {
      setThickness(next);
      setSectionName(null);
    }
    if (field === "taperRatio") return setTaperRatio(next);
    if (field === "sectionMomentSlope") setSectionMomentSlope(next);
    setView((current) => ({
      ...current,
      sectionEntered: SECTION_FIELDS.some((spec) => spec.field === field)
        ? [...new Set([...entered, field])]
        : current.sectionEntered,
      sectionName: field === "thicknessToChord" ? null : current.sectionName,
      inputs: { ...current.inputs, [field]: next },
    }));
  };

  const toggle = (key: string, open: boolean) =>
    setView((current) => {
      if (current.openSections.includes(key) === open) return current;
      return {
        ...current,
        openSections: open
          ? [...current.openSections, key]
          : current.openSections.filter((entry) => entry !== key),
      };
    });

  const section = (key: string) => ({
    open: view.openSections.includes(key),
    onToggle: (open: boolean) => toggle(key, open),
  });
  const missing = SECTION_FIELDS.map(({ field }) => field).filter(
    (field) => !entered.includes(field)
  );
  const entries = (key: string, title: string, specs: EntrySpec[]) => (
    <InputSection
      title={title}
      unresolved={specs.filter(({ field }) => missing.includes(field)).length}
      {...section(key)}
    >
      {specs.map((spec) => (
        <NumberEntry
          key={spec.field}
          id={`aero-${spec.field}`}
          spec={spec}
          value={missing.includes(spec.field) ? null : inputs[spec.field]}
          onChange={(next) => setField(spec.field, next)}
        />
      ))}
    </InputSection>
  );

  const clMaxNote = hasAirfoil
    ? "Enter CL max under Airfoil in the entries to see the stall speed."
    : undefined;
  const clMaxWaiting = hasClMax
    ? null
    : "Wing CL max and clean stall speed appear once you enter CL max for this airfoil.";

  return (
    <SheetFrame
      title={
        hasClMax
          ? `The wing stalls at ${nf(result.threeD.cleanStallSpeedKt, 1)} kt with the flaps up`
          : "Wing and airfoil"
      }
      note={
        hasClMax
          ? `The entries here assume a stall at ${nf(inputs.stallSpeedKcas, 0)} kt.`
          : clMaxNote
      }
      attention={
        <>
          {hasAirfoil || requested ? null : (
            <Attention
              title="The wing has no airfoil"
              action="Choose an airfoil"
              onAction={goToAirfoils}
            >
              {confirmed
                ? "Stall speed, lift and drag depend on it."
                : "Choose one before you confirm this sheet."}
            </Attention>
          )}
          {hasAirfoil || confirmed ? (
            <StageCommitBar
              onConfirm={publishPlanform}
              quantities={OWNED_QUANTITIES}
              stage="wingAndAirfoil"
            />
          ) : null}
        </>
      }
      results={[
        { label: "Span", value: `${nf(result.plan.spanM, 2)} m` },
        {
          label: "Wing CL max",
          value: hasClMax ? nf(result.threeD.wingClmax, 3) : null,
        },
        { label: "Span efficiency", value: nf(result.oswald.average, 3) },
      ]}
      entries={
        <>
          {entries("planform", "Planform", PLANFORM_FIELDS)}
          {entries("section", "Airfoil", SECTION_FIELDS)}
          <InputSection title="From other sheets" {...section("carried")}>
            <CarriedList
              prefix="aero"
              specs={CARRIED_FIELDS.map((spec) => ({
                ...spec,
                value: nf(inputs[spec.field], 3),
                resolved: true,
              }))}
            />
          </InputSection>
          <ResetButton
            onClick={() => {
              withdraw();
              setDihedral(null);
              setSectionName(null);
              setTwist(null);
              resetQuantities([
                "wingIncidenceDeg",
                "sweepQuarterChordDeg",
                "thicknessToChord",
              ]);
              setView({ ...DEFAULT_VIEW, sectionEntered: [] });
            }}
          >
            Reset wing entries
          </ResetButton>
        </>
      }
    >
      <WingPlanform
        dihedralDeg={inputs.dihedralDeg}
        incidenceDeg={inputs.incidenceDeg}
        meanChordM={result.plan.meanChordM}
        rootChordM={result.plan.rootChordM}
        spanM={result.plan.spanM}
        sweepLeadingEdgeDeg={inputs.sweepLeadingEdgeDeg}
        tipChordM={result.plan.tipChordM}
        twistDeg={inputs.twistDeg}
        yMgcM={result.plan.yMgcM}
      />

      <AirfoilPicker
        applied={view.sectionName}
        typed={hasAirfoil}
        onApply={applySection}
        requested={requested}
        cruise={aviationCruise.cruise}
        missingCruise={missingCruiseNotice}
      />

      <div className="grid gap-6 xl:grid-cols-2">
        <Readouts
          rows={[
            { label: "Span", value: `${nf(result.plan.spanM, 4)} m`, hint: { cell: "B6", formula: "√(S × AR)", body: "Tip to tip. Follows from the wing area and the aspect ratio." } },
            { label: "Mean chord", value: `${nf(result.plan.meanChordM, 4)} m`, hint: { cell: "B7", formula: "span / AR", body: "The chord the section data is read at, and the reference length for the wing Reynolds number." } },
            { label: "Root chord", value: `${nf(result.plan.rootChordM, 4)} m`, hint: { formula: "2 × mean chord / (1 + taper)", body: "Chord at the centreline. Sets the structural depth the wing box is built in." } },
            { label: "Tip chord", value: `${nf(result.plan.tipChordM, 4)} m`, hint: { formula: "root × taper", body: "Chord at the tip." } },
            { label: "Mean chord station", value: `${nf(result.plan.yMgcM, 4)} m`, hint: { cell: "B16", body: "Spanwise station where the mean chord sits. The bending moment is taken about it." } },
          ]}
          title="Planform"
        />
        <Readouts
          rows={[
            { label: "Mach at stall", value: nf(result.flow.machAtStall, 4), hint: { cell: "F15", body: "Low enough that compressibility barely matters, which is what the next line confirms." } },
            { label: "Prandtl-Glauert factor", value: nf(result.flow.prandtlGlauert, 4), hint: { cell: "F16", formula: "√(1 − M²)", body: "The compressibility correction. Close to 1, the air behaves as if it could not be compressed." } },
            { label: "Lift slope ratio", value: hasAirfoil ? nf(result.flow.sectionSlopeRatio, 4) : null, hint: { cell: "F17", body: "Section lift slope over 2π. Feeds the Polhamus three-dimensional slope." } },
            { label: "Leading edge suction", value: nf(result.flow.leadingEdgeSuction, 4), hint: { cell: "F18", body: "Leading-edge suction parameter from the leading-edge sweep. Only the Douglas span-efficiency method uses it." } },
          ]}
          title="Compressibility"
          waiting={
            hasAirfoil ? null : "Lift slope ratio appears once you choose an airfoil."
          }
        />
        <Readouts
          rows={[
            { label: "Mean chord at stall", value: millions(result.flow.reynoldsMeanChordStall), hint: { cell: "F6", body: "Read the tunnel table at this Reynolds number when picking the section CL max." } },
            { label: "Mean chord at liftoff", value: millions(result.flow.reynoldsMeanChordTakeoff), hint: { cell: "F7", body: "At the liftoff speed." } },
            { label: "Mean chord at cruise", value: millions(result.flow.reynoldsMeanChordCruise), hint: { cell: "F8", body: "At cruise, and at a different viscosity from the low-speed rows." } },
            { label: "Root at stall", value: millions(result.flow.reynoldsRootStall), hint: { body: "The root chord is longer, so it runs at a higher Reynolds number than the mean." } },
            { label: "Tip at stall", value: millions(result.flow.reynoldsTipStall), hint: { body: "The tip is the lowest Reynolds number on the wing, and so the first place the section data stops being trustworthy." } },
          ]}
          title="Reynolds number"
        />
        <Readouts
          rows={[
            { label: "Lift slope, Polhamus", value: hasAirfoil ? `${nf(result.threeD.liftSlopePolhamusPerRad, 4)} per radian` : null, hint: { cell: "L11", body: "Three-dimensional lift-curve slope accounting for sweep and compressibility.", cite: "Polhamus" } },
            { label: "Lift slope, Helmbold", value: `${nf(result.threeD.liftSlopeHelmboldPerRad, 4)} per radian`, hint: { cell: "L13", formula: "2πAR / (2 + √(AR² + 4))", body: "The simpler estimate, on aspect ratio alone. The gap between the two is the sweep and compressibility effect.", cite: "Helmbold" } },
            { label: "CL at zero incidence", value: hasAirfoil ? nf(result.threeD.liftAtZeroIncidence, 4) : null, hint: { cell: "L14", body: "Lift the wing makes rigged at zero, from the section's zero-lift angle." } },
            { label: "Pitching moment", value: hasAirfoil ? nf(result.threeD.momentSlope, 4) : null, hint: { cell: "L15", body: "Wing pitching-moment slope. Negative, so the wing alone is stable in pitch." } },
            { label: "Wing CL max", value: hasClMax ? nf(result.threeD.wingClmax, 4) : null, hint: { cell: "L18", body: "Maximum lift for the whole wing. It carries a known error, described in the notes." } },
            { label: "Clean stall speed", value: hasClMax ? `${nf(result.threeD.cleanStallSpeedKt, 2)} kt` : null, hint: { cell: "O20", body: "What this CL max implies for the stall. Compare it with the stall speed the wing area was sized for." } },
          ]}
          title="Lift of the whole wing"
          waiting={
            hasAirfoil
              ? clMaxWaiting
              : "The Polhamus lift slope, CL at zero incidence, pitching moment, CL max and stall speed appear once you choose an airfoil."
          }
        />
      </div>

      <Panel
        title="Span efficiency by method"
        hint={{
          body: "The average rests on the swept, Brandt and Douglas methods. The spread between the four carries straight through to the induced drag.",
        }}
      >
        <dl className="m-0">
          {result.oswald.methods.map((method) => (
            <ValueRow
              hint={{
                cell: method.cell,
                body: method.inAverage
                  ? `${method.label} estimate of the span efficiency, one of the three in the average.`
                  : `${method.label} estimate. It is left out of the average, but the Mission sheet uses this one alone.`,
              }}
              id={`oswald-${method.key}`}
              key={method.key}
              label={method.label}
              note={method.inAverage ? undefined : "not in the average"}
              value={nf(method.value, 3)}
            />
          ))}
        </dl>
      </Panel>

      <Notes idPrefix="aero" warnings={warnings} />
    </SheetFrame>
  );
}
