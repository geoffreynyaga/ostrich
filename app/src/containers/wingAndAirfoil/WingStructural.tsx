/*
 * Structure: sizes the wing box and weighs it.
 */
import { FT2_PER_M2 } from "../../domain/constants";
import { useAtomValue } from "jotai";
import { useMemo } from "react";

import type { Waiting } from "../../components/sheet/waiting";
import { Blocked } from "../../components/sheet/Blocked";
import { mtowLbAtom, quantityStatusesAtom, taperRatioAtom, wingLoadingOverrideAtom } from "../../domain/atoms";
import { planform as wingGeometry } from "./aerofoilCompute";
import { BarList } from "../../components/sheet/BarList";
import { DataTable } from "../../components/sheet/DataTable";
import { NumberEntry, ResetButton } from "../../components/sheet/EntryRow";
import type { HintSpec } from "../../components/sheet/Hint";
import { InputSection } from "../../components/sheet/InputSection";
import { Notes, Panel } from "../../components/sheet/Panel";
import { CarriedList, Readings, type Reading } from "../../components/sheet/SheetEntry";
import { Attention, SheetFrame } from "../../components/sheet/SheetFrame";
import { listOf } from "../../components/sheet/listOf";
import { resolvedPlanformAtom } from "../../domain/layoutInputs";
import { ALUMINUM_2024_T3 } from "../../domain/structures";
import { usePersistentState } from "../../hooks/usePersistentState";
import {
  AVAILABLE_SHEET_THICKNESSES_IN,
  type CompositeLayup,
  compositeMaterialOverrides,
  DEFAULT_COMPOSITE_LAYUP,
  selectSheet,
  StructureInputs,
  structureWarnings,
  wingBoxBuckling,
  type WingBoxMaterialKind,
  wingStructure,
} from "./structureCompute";
import { WORKBOOK_INPUTS } from "./structureFixture";

const nf = (value: number, digits = 3) => {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value);
};

interface EntrySpec extends HintSpec {
  field: keyof StructureInputs;
  unit?: string;
}

const MATERIAL_FIELDS: EntrySpec[] = [
  { field: "ultimateShearStressPsi", label: "Shear stress allowed", unit: "psi", cell: "B5", body: "Shear the skin and web are allowed to carry. Sets both required gauges." },
  { field: "ultimateCompressiveStressPsi", label: "Compressive stress allowed", unit: "psi", cell: "B6", body: "Compression the spar caps are allowed to carry. Sets the cap area." },
  { field: "aluminiumDensityLbfIn3", label: "Density of 2024 aluminum", unit: "lbf/in³", cell: "F2", body: "Density of 2024 aluminum. Every member weight is this times a volume." },
  { field: "rearSparChordFraction", label: "Rear spar", unit: "of chord", cell: "B7", body: "Where the rear spar sits, as a fraction of chord. With the root chord it fixes the torsion cell length." },
];

const GAUGE_FIELDS: EntrySpec[] = [
  { field: "skinThicknessIn", label: "Skin at the root", unit: "in", cell: "I13", body: "Skin gauge selected from stock at the root. Must clear what torsion requires." },
  { field: "skinThicknessTipIn", label: "Skin at the tip", unit: "in", cell: "I14", body: "Skin gauge at the tip." },
  { field: "webThicknessIn", label: "Web at the root", unit: "in", cell: "I20", body: "Web gauge selected from stock at the root. Must clear what shear requires." },
  { field: "webThicknessTipIn", label: "Web at the tip", unit: "in", cell: "I21", body: "Web gauge at the tip." },
];

const CARRIED_FIELDS: EntrySpec[] = [
  { field: "wingAreaFt2", label: "Wing area", unit: "ft²", cell: "H80", origin: "SHEET 02", body: "Reference area, in square feet on this sheet rather than metres." },
  { field: "designWeightLbf", label: "Design weight", unit: "lbf", cell: "I32", origin: "SHEET 01", body: "Design gross weight. Every load on this sheet scales on it." },
  { field: "ultimateLoadFactor", label: "Ultimate load factor", cell: "C4", origin: "SHEET 05", body: "Ultimate load factor. Multiplied by the weight to give the design load." },
  { field: "diveSpeedKcas", label: "Dive speed", unit: "kt", cell: "C9", origin: "SHEET 05", body: "Dive speed. The torsion is taken at this speed, where dynamic pressure is highest." },
  { field: "taperRatio", label: "Taper ratio", cell: "B5", origin: "SHEET 06", body: "Tip chord over root chord. Appears in the cap area, in the second moment of area and in every member weight." },
  { field: "spanM", label: "Span", unit: "m", cell: "B6", origin: "SHEET 06", body: "Span. Every member weight is a length times a section area times this." },
  { field: "meanChordM", label: "Mean chord", unit: "m", cell: "B7", origin: "SHEET 06", body: "Mean chord, the reference length for the torsion." },
  { field: "rootChordM", label: "Root chord", unit: "m", cell: "B8", origin: "SHEET 06", body: "Root chord. With the thickness ratio it gives the structural depth the box is built in." },
  { field: "yMgcM", label: "Mean chord station", unit: "m", cell: "B16", origin: "SHEET 06", body: "Spanwise station of the mean chord. The bending moment is taken about it." },
  { field: "thicknessToChord", label: "Thickness ratio", cell: "B32", origin: "SHEET 06", body: "Thickness ratio. Sets the structural depth, so a thinner wing needs heavier caps." },
  { field: "sectionMomentCoefficient", label: "Pitching moment", cell: "B28", origin: "SHEET 06", body: "Section pitching moment. Negative, so the torsion comes out negative — it is the magnitude that sizes the skin." },
];

interface ViewState {
  inputs: StructureInputs;
  materialKind?: WingBoxMaterialKind;
  layup?: CompositeLayup;
  openSections: string[];
}

const DEFAULT_VIEW: ViewState = {
  inputs: WORKBOOK_INPUTS,
  materialKind: "aluminum",
  layup: DEFAULT_COMPOSITE_LAYUP,
  openSections: ["gauge", "material"],
};

const GAUGE_COLUMNS = [
  { id: "member", header: "Part" },
  { id: "required", header: "Needed, in" },
  { id: "stock", header: "Next stock sheet, in" },
  { id: "selected", header: "Selected, in" },
];

const BUCKLING_COLUMNS = [
  { id: "member", header: "Panel" },
  { id: "applied", header: "Applied shear, psi" },
  { id: "critical", header: "Buckling limit, psi" },
  { id: "ratio", header: "Load used" },
];

export default function WingStructural() {
  const [view, setView] = usePersistentState<ViewState>(
    "kenya-one:structure:view",
    DEFAULT_VIEW
  );
  const planform = useAtomValue(resolvedPlanformAtom);
  const weight = useAtomValue(mtowLbAtom);
  const taper = useAtomValue(taperRatioAtom);
  const statuses = useAtomValue(quantityStatusesAtom);
  const loading = useAtomValue(wingLoadingOverrideAtom);
  const materialKind: WingBoxMaterialKind = view.materialKind ?? "aluminum";
  const layup: CompositeLayup = view.layup ?? DEFAULT_COMPOSITE_LAYUP;

  const compositeProps = useMemo(
    () =>
      materialKind === "composite" ? compositeMaterialOverrides(layup) : null,
    [materialKind, layup]
  );

  const inputs = useMemo<StructureInputs>(() => {
    const withPlanform = planform?.root != null
      ? {
          ...view.inputs,
          ...wingGeometry({ wingAreaM2: planform.area, aspectRatio: planform.aspect, taperRatio: taper }),
          taperRatio: taper,
          designWeightLbf: weight,
          aspectRatio: planform.aspect,
          wingAreaFt2: planform.area * FT2_PER_M2,
        }
      : view.inputs;
    if (!compositeProps) return withPlanform;
    return {
      ...withPlanform,
      ultimateCompressiveStressPsi: compositeProps.ultimateCompressiveStressPsi,
      ultimateShearStressPsi: compositeProps.ultimateShearStressPsi,
      aluminiumDensityLbfIn3: compositeProps.aluminiumDensityLbfIn3,
    };
  }, [planform, view.inputs, compositeProps, weight, taper]);

  const activeMaterial = compositeProps?.material ?? ALUMINUM_2024_T3;
  const calculation = useMemo(() => {
    if (planform?.root == null) return null;
    const result = wingStructure(inputs);
    const buckling = wingBoxBuckling(inputs, result, activeMaterial);
    return { result, buckling, warnings: structureWarnings(inputs, result, buckling) };
  }, [planform, inputs, activeMaterial]);

  const setField = (field: keyof StructureInputs, next: number) =>
    setView((current) => ({
      ...current,
      inputs: { ...current.inputs, [field]: next },
    }));

  const setMaterialKind = (next: WingBoxMaterialKind) =>
    setView((current) => ({ ...current, materialKind: next }));

  const setLayup = (field: keyof CompositeLayup, next: number) =>
    setView((current) => {
      const cur = current.layup ?? DEFAULT_COMPOSITE_LAYUP;
      const updated = { ...cur, [field]: next };
      if (updated.fraction0 + updated.fraction45 > 1) {
        if (field === "fraction0") {
          updated.fraction45 = Math.max(0, 1 - updated.fraction0);
        } else if (field === "fraction45") {
          updated.fraction0 = Math.max(0, 1 - updated.fraction45);
        }
      }
      return { ...current, layup: updated };
    });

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
  const entries = (key: string, title: string, specs: EntrySpec[]) => (
    <InputSection title={title} {...section(key)}>
      {specs.map((spec) => (
        <NumberEntry
          key={spec.field}
          id={`str-${spec.field}`}
          spec={spec}
          value={inputs[spec.field]}
          onChange={(next) => setField(spec.field, next)}
        />
      ))}
    </InputSection>
  );

  const rail = (
    <>
      {entries("gauge", "Selected thicknesses", GAUGE_FIELDS)}
      <InputSection title="Material and rear spar" {...section("material")}>
        <div className="mb-3 flex gap-1.5">
          {(
            [
              ["aluminum", "2024-T3 aluminum"],
              ["composite", "Carbon/epoxy"],
            ] as const
          ).map(([kind, label]) => (
            <button
              key={kind}
              type="button"
              onClick={() => setMaterialKind(kind)}
              className={`flex-1 rounded px-2 py-1.5 text-xs font-medium transition ${
                materialKind === kind
                  ? "bg-ink text-white"
                  : "bg-studio-panel text-ink-muted hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {materialKind === "composite" ? (
          <>
            <NumberEntry
              id="str-layup-f0"
              spec={{
                label: "0° plies (bending)",
                unit: "frac",
                body: "Fraction of carbon/epoxy plies oriented along the span to carry bending.",
                typical: "0.4 to 0.7 for wing boxes.",
                cite: "Jones, Mechanics of Composite Materials, Ch. 4",
              }}
              value={layup.fraction0}
              onChange={(next) =>
                setLayup("fraction0", Math.max(0, Math.min(1, next)))
              }
            />
            <NumberEntry
              id="str-layup-f45"
              spec={{
                label: "±45° plies (shear)",
                unit: "frac",
                body: "Fraction of plies at ±45° to carry shear and torsion. Remaining plies sit at 90°.",
                typical: "0.2 to 0.5.",
                cite: "Jones, Mechanics of Composite Materials, Ch. 4",
              }}
              value={layup.fraction45}
              onChange={(next) =>
                setLayup("fraction45", Math.max(0, Math.min(1, next)))
              }
            />
            <NumberEntry
              id="str-layup-strain"
              spec={{
                label: "Allowable fiber strain",
                body: "Design strain limit for AS4/3501-6 carbon/epoxy accounting for impact damage and holes.",
                typical: "0.003 to 0.005.",
                cite: "Soden, Hinton & Kaddour, 1998",
              }}
              value={layup.allowableStrain}
              onChange={(next) =>
                setLayup("allowableStrain", Math.max(0.001, Math.min(0.015, next)))
              }
            />
            <NumberEntry
              id="str-rearSparChordFraction"
              spec={MATERIAL_FIELDS[3]}
              value={inputs.rearSparChordFraction}
              onChange={(next) => setField("rearSparChordFraction", next)}
            />
            <p className="mt-2 text-xs text-ink-muted">
              90° plies: {Math.round(Math.max(0, 1 - layup.fraction0 - layup.fraction45) * 100)}% ·
              Allowables: {nf(inputs.ultimateCompressiveStressPsi, 0)} psi axial,{" "}
              {nf(inputs.ultimateShearStressPsi, 0)} psi shear
            </p>
          </>
        ) : (
          MATERIAL_FIELDS.map((spec) => (
            <NumberEntry
              key={spec.field}
              id={`str-${spec.field}`}
              spec={spec}
              value={inputs[spec.field]}
              onChange={(next) => setField(spec.field, next)}
            />
          ))
        )}
      </InputSection>
      {calculation && <InputSection title="From other sheets" {...section("carried")}>
        <CarriedList
          prefix="str"
          specs={CARRIED_FIELDS.map((spec) => ({
            ...spec,
            value: nf(inputs[spec.field], 3),
            resolved: true,
          }))}
        />
      </InputSection>}
      <ResetButton onClick={() => setView({ ...DEFAULT_VIEW })}>
        Reset structure entries
      </ResetButton>
    </>
  );

  if (!calculation) {
    const waiting: Waiting[] = [];
    if (statuses.mtowLb !== "confirmed" || !(weight > 0))
      waiting.push({ path: "mtow", need: "takeoff weight" });
    if (statuses.aspectRatio !== "confirmed")
      waiting.push({ path: "sref", need: "aspect ratio" });
    if (loading === null && (statuses.clMax !== "confirmed" || statuses.stallSpeedKcas !== "confirmed"))
      waiting.push({ path: "sref", need: "wing loading from stall speed and maximum lift coefficient" });
    if (statuses.taperRatio !== "confirmed" || !(taper > 0))
      waiting.push({ path: "wing-and-airfoil", need: "taper ratio" });
    if (!waiting.length)
      waiting.push({ path: "sref", need: "valid aspect ratio and wing loading" });
    return (
      <SheetFrame title="Wing structure" results={[]} entries={rail}>
        <Blocked waiting={waiting} />
      </SheetFrame>
    );
  }
  const { result, buckling, warnings } = calculation;
  const gauges = [
    {
      field: "skinThicknessIn" as const,
      label: "Skin",
      required: result.requiredSkinThicknessIn,
    },
    {
      field: "webThicknessIn" as const,
      label: "Web",
      required: result.requiredWebThicknessIn,
    },
  ].map((gauge) => {
    const stock = selectSheet(gauge.required);
    const selected = inputs[gauge.field];
    return { ...gauge, stock, selected, short: stock !== null && selected < stock };
  });
  const thin = gauges.filter(({ short }) => short);
  const unmade = gauges
    .filter(({ stock }) => stock === null)
    .map(({ label }) => label.toLowerCase());

  const weights: [label: string, value: number, cell: string][] = [
    ["Skin", result.skinWeightLbf, "I16"],
    ["Web", result.webWeightLbf, "I22"],
    ["Spar caps", result.capWeightLbf, "I26"],
    [`${result.ribCount} ribs`, result.ribWeightLbf, "I28"],
  ];

  const loads: Reading[] = [
    ["Bending moment", `${nf(result.maxBendingMomentLbf, 0)} lbf`, "B11", "Root bending moment at the ultimate load factor."],
    ["Torsion", `${nf(result.torsionLbf, 0)} lbf`, "I10", "Taken at the dive speed, where dynamic pressure is highest. Negative because the section moment is; the magnitude sizes the skin."],
    ["Shear force", `${nf(result.shearForceLbf, 0)} lbf`, "I17", "Half the ultimate design load, carried by one wing's web."],
    ["Bending force", `${nf(result.bendingForceLbf, 0)} lbf`, "I23", "The couple the spar caps resolve the bending moment into, over the structural depth."],
    ["Spar cap area needed", `${nf(result.requiredCapAreaIn2, 3)} in²`, "I24", "Cap area that force needs at the allowable compressive stress."],
    ["Second moment of area", `${nf(result.secondMomentFt4, 6)} ft⁴`, "B13", "Second moment of area of the box. It carries the known error in the notes."],
  ];

  let title = "The skin and web are thick enough at the root";
  if (thin.length) {
    const parts = listOf(thin.map(({ label }) => label.toLowerCase()));
    title = `The ${parts} ${thin.length === 1 ? "is" : "are"} too thin at the root`;
  } else if (unmade.length) {
    title = `No stock sheet is thick enough for the ${listOf(unmade)}`;
  }

  return (
    <SheetFrame
      title={title}
      note={`The structure of both wings weighs ${nf(result.wingWeightLbf, 0)} lbf.`}
      attention={
        thin.length ? (
          <Attention
            title={thin.length === 1 ? "1 part is too thin" : `${thin.length} parts are too thin`}
            action="Use the next stock sheet"
            onAction={() =>
              thin.forEach(({ field, stock }) => stock && setField(field, stock))
            }
          >
            {thin
              .map(
                ({ label, stock, selected }) =>
                  `${label} needs ${stock} in, not ${selected} in.`
              )
              .join(" ")}
          </Attention>
        ) : null
      }
      results={[
        {
          label: "Both wings",
          value: `${nf(result.wingWeightLbf, 1)} lbf`,
          hint: {
            cell: "I30",
            formula: "2 × (skin + web + caps + ribs)",
            body: "Weight of the wing structure. Compare it with the wing on the Component weights sheet.",
          },
        },
        { label: "Spar cap area", value: `${nf(result.sparCapAreaIn2, 3)} in²` },
      ]}
      entries={rail}
    >
      <Panel
        flush
        title="Thickness needed and selected"
        hint={{
          body: `Torsion sizes the skin and shear sizes the web. Stock sheets are ${AVAILABLE_SHEET_THICKNESSES_IN.map(
            (thickness) => `${thickness} in`
          ).join(", ")}, and nothing thinner than 0.02 in is used.`,
          cell: "I11, I18",
        }}
      >
        <DataTable
          columns={GAUGE_COLUMNS}
          rows={gauges.map(({ label, required, stock, selected, short }) => ({
            id: label,
            cells: {
              member: label,
              required: nf(required, 4),
              stock: stock === null ? "None thick enough" : nf(stock, 3),
              selected: (
                <span
                  className={`font-semibold ${short ? "text-accent-dark" : "text-ink"}`}
                >
                  {nf(selected, 3)}
                </span>
              ),
            },
          }))}
        />
      </Panel>

      <Panel
        flush
        title="Plate shear buckling at the root"
        hint={{
          body: "Checks whether the unstiffened root skin panel or spar web buckles in shear before reaching material strength. Values above 100% indicate stringers, closer ribs, or a thicker gauge are required.",
          cite: "Stroud & Agranoff, NASA TN D-8257; Timoshenko & Gere §9.6",
        }}
      >
        <DataTable
          columns={BUCKLING_COLUMNS}
          rows={[
            {
              id: "skin-buckling",
              cells: {
                member: "Root skin cell",
                applied: nf(buckling.skinShearStressPsi, 0),
                critical: nf(buckling.skinCriticalShearPsi, 0),
                ratio: (
                  <span
                    className={`font-semibold ${
                      buckling.skinBucklingIndex > 1
                        ? "text-accent-dark"
                        : "text-ink"
                    }`}
                  >
                    {`${Math.round(buckling.skinBucklingIndex * 100)}%`}
                  </span>
                ),
              },
            },
            {
              id: "web-buckling",
              cells: {
                member: "Root spar web",
                applied: nf(buckling.webShearStressPsi, 0),
                critical: nf(buckling.webCriticalShearPsi, 0),
                ratio: (
                  <span
                    className={`font-semibold ${
                      buckling.webBucklingIndex > 1
                        ? "text-accent-dark"
                        : "text-ink"
                    }`}
                  >
                    {`${Math.round(buckling.webBucklingIndex * 100)}%`}
                  </span>
                ),
              },
            },
          ]}
        />
      </Panel>

      <Panel title="Weight of one wing" aside="lbf">
        <div className="pt-2">
          <BarList
            bars={weights.map(([label, value, cell]) => ({
              id: `str-weight-${cell}`,
              label,
              value,
              text: nf(value, 1),
            }))}
          />
        </div>
      </Panel>

      <Panel title="Loads on the box">
        <Readings prefix="str-load" rows={loads} />
      </Panel>

      <Notes idPrefix="str" warnings={warnings} />
    </SheetFrame>
  );
}
