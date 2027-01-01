import { useMemo } from "react";
import { useAtomValue } from "jotai";
import { Link } from "react-router-dom";
import {
  createColumnHelper,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";

import { DRAG_FIELDS, dragBuildup, type DragItem } from "../model/dragBuildup";
import { toText, writeChoices } from "../model/fields";
import { FRICTION } from "../model/sizingFields";
import { assemblyAtom } from "../state/studySession";
import { useStudy } from "../state/StudyProvider";
import { Button, Notice } from "../ui/controls";
import { DataTable } from "../ui/DataTable";
import { EntryRow } from "../ui/EntryRow";
import { ShareMap } from "../ui/ShareMap";
import { PanelSection, StepFrame } from "../ui/StepFrame";
import { Unavailable } from "../ui/Unavailable";

const column = createColumnHelper<DragItem>();
const percent = (share: number) => `${Math.round(share * 100)}%`;
const formatRe = (re: number | null) => {
  if (re === null) return "";
  return re >= 1e6 ? `${(re / 1e6).toFixed(2)}M` : `${Math.round(re / 1000)}k`;
};

const COLUMNS = [
  column.accessor("label", { header: "Component" }),
  column.accessor("reynolds", {
    header: "Reynolds number",
    cell: (info) => formatRe(info.getValue()),
  }),
  column.accessor("cf", {
    header: "Friction, Cf × 10⁴",
    cell: (info) =>
      info.getValue() === null ? "" : toText(info.getValue()! * 1e4, 1),
  }),
  column.accessor("formFactor", {
    header: "Form factor",
    cell: (info) =>
      info.getValue() === null ? "" : toText(info.getValue()!, 2),
  }),
  column.accessor("cd0", {
    header: "CD0 × 10⁴",
    cell: (info) => toText(info.getValue() * 1e4, 1),
  }),
  column.accessor("note", { header: "Basis" }),
];

const KINDS = {
  "Wing and tail": "bg-chart-blue",
  "Body, booms and gear": "bg-chart-green",
  "Stopped propellers": "bg-chart-amber",
  "External and exposed equipment": "bg-chart-purple",
  Leakage: "bg-ink-muted",
};

const KIND_OF: Partial<Record<string, keyof typeof KINDS>> = {
  fuselage: "Body, booms and gear",
  booms: "Body, booms and gear",
  "landing-gear": "Body, booms and gear",
  "stopped-rotors": "Stopped propellers",
  "external-payload": "External and exposed equipment",
  "exposed-payload": "External and exposed equipment",
  "exposed-battery": "External and exposed equipment",
  "exposed-motors": "External and exposed equipment",
  "exposed-avionics": "External and exposed equipment",
};

const LEAKAGE = "Leakage and excrescence";

export function DragStep() {
  const { study, update } = useStudy();
  const { draft } = study;
  const flight = useAtomValue(assemblyAtom);
  const result = useMemo(
    () => dragBuildup(draft, flight.status === "ok" ? flight : null),
    [draft, flight]
  );
  const ok = result.status === "ok" ? result : null;

  const parts = useMemo(
    () => (ok ? [...ok.items].sort((a, b) => b.cd0 - a.cd0) : []),
    [ok]
  );
  const table = useReactTable({
    data: parts,
    columns: COLUMNS,
    getCoreRowModel: getCoreRowModel(),
  });

  const topItem = parts[0];
  const topName = topItem?.label.replace(/^[A-Z](?=[a-z])/, (first) =>
    first.toLowerCase()
  );

  return (
    <StepFrame
      step="drag"
      title={ok ? `Most drag comes from the ${topName}` : "Drag"}
      note={
        ok && topItem
          ? `That is ${percent(topItem.cd0 / ok.totalCd0)} of the drag without lift.`
          : undefined
      }
      alerts={
        ok &&
        ok.exposedParts.length > 0 &&
        ok.enteredCfe !== null &&
        ok.enteredCfe < ok.equivalentCfe * 0.9 ? (
          <Notice title="Exposed equipment drag is missing from Sizing">
            {ok.exposedParts.length} confirmed{" "}
            {ok.exposedParts.length === 1 ? "part extends" : "parts extend"}{" "}
            outside the airframe skin and{" "}
            {ok.exposedParts.length === 1 ? "adds" : "add"}{" "}
            {toText(ok.exposedEquipmentCd0 * 1e4, 1)} drag counts (CD0{" "}
            {toText(ok.exposedEquipmentCd0, 4)}). Sizing currently uses Cfe{" "}
            {toText(ok.enteredCfe, 5)} instead of{" "}
            {toText(ok.equivalentCfe, 5)}. Enclose the parts in a pod or apply
            the updated Cfe to Sizing.
          </Notice>
        ) : undefined
      }
      summary={[
        { label: "Zero-lift drag", value: ok && toText(ok.totalCd0, 4) },
        {
          label: "Equivalent friction",
          value: ok && toText(ok.equivalentCfe, 5),
        },
        {
          label: "Friction entered in Sizing",
          value:
            ok?.enteredCfe !== null && ok ? toText(ok.enteredCfe, 5) : null,
        },
        {
          label: "Wing Reynolds number",
          value: ok && formatRe(ok.wingMacRe),
        },
      ]}
      rail={DRAG_FIELDS.map((field) => (
        <EntryRow key={field.id} field={field} />
      ))}
      after={
        ok ? (
          <PanelSection
            title="Apply to sizing"
            hint={{
              label: "Apply to sizing",
              body: "Sizing and Energy compute CD0 from Cfe × (Swet / Sref). Copying the equivalent Cfe here links this component build-up into mass and battery calculations.",
              cite: "Raymer, Aircraft Design, 6th ed., §12.5",
            }}
          >
            <Button
              primary
              onClick={() =>
                update((prev) => ({
                  ...prev,
                  draft: writeChoices(prev.draft, {
                    [FRICTION.id]: toText(ok.equivalentCfe, 5),
                  }),
                }))
              }
            >
              Use Cfe {toText(ok.equivalentCfe, 5)} in Sizing
            </Button>
          </PanelSection>
        ) : undefined
      }
    >
      {ok ? (
        <div className="flex flex-col gap-7">
          <ShareMap
            label={`Share of the drag without lift. The ${topName} makes ${percent(topItem.cd0 / ok.totalCd0)}.`}
            kinds={KINDS}
            shares={[
              ...parts.map(({ id, label, cd0 }) => ({
                label,
                value: cd0,
                kind: KIND_OF[id] ?? "Wing and tail",
              })),
              { label: LEAKAGE, value: ok.excrescenceCd0, kind: "Leakage" },
            ]}
          />

          <table className="w-full max-w-[860px] border-collapse text-copy text-ink-body [&_td]:py-2 [&_td]:text-right [&_th]:py-2 [&_th]:font-normal [&_thead_th]:text-right [&_thead_th]:text-small [&_thead_th]:text-ink-muted [&_tr>:first-child]:text-left [&_tr]:border-b [&_tr]:border-studio-rule">
            <caption className="mb-1 text-left text-lead font-semibold text-ink">
              Drag without lift, by component
            </caption>
            <thead>
              <tr>
                <th scope="col">Component</th>
                <th scope="col">CD0 × 10⁴</th>
                <th scope="col">Share</th>
              </tr>
            </thead>
            <tbody>
              {[...parts, { label: LEAKAGE, cd0: ok.excrescenceCd0 }]
                .sort((a, b) => b.cd0 - a.cd0)
                .map(({ label, cd0 }) => (
                  <tr key={label}>
                    <th scope="row">{label}</th>
                    <td>{toText(cd0 * 1e4, 1)}</td>
                    <td className="font-semibold text-ink">
                      {percent(cd0 / ok.totalCd0)}
                    </td>
                  </tr>
                ))}
              <tr className="font-semibold text-ink">
                <th scope="row" className="!font-semibold">
                  Total
                </th>
                <td>{toText(ok.totalCd0 * 1e4, 1)}</td>
                <td>100%</td>
              </tr>
            </tbody>
          </table>

          <details className="max-w-[920px]">
            <summary className="cursor-pointer text-copy font-medium text-ink">
              How each figure is worked out
            </summary>
            <DataTable table={table} />
            <p className="mb-0 mt-3 text-small text-ink-muted">
              {LEAKAGE} is a percentage of the component sum. Wetted area over
              wing area is {toText(ok.wettedM2 / ok.wingAreaM2, 2)}.
            </p>
          </details>
        </div>
      ) : (
        <Unavailable>
          {result.status === "blocked" ? result.message : ""}
          {result.status === "blocked" && result.step === "airfoil" ? (
            <p className="mb-0">
              <Link className="underline" to={`/drones/${study.id}/airfoil`}>
                Go to Airfoil
              </Link>
            </p>
          ) : null}
        </Unavailable>
      )}
    </StepFrame>
  );
}
