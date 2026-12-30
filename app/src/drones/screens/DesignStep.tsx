import { useDeferredValue, useMemo, useState, type ReactNode } from "react";

import { AIRFOIL } from "../model/airfoil";
import {
  breakConflict,
  designGroups,
  geometryOf,
  hasWinglets,
} from "../model/designFields";
import { readChoice, toText } from "../model/fields";
import { LAYOUT } from "../model/layoutFields";
import { hasChanges, revisionLabel, revisionOf } from "../model/revisions";
import { openStarts } from "../model/starts";
import { useStudy } from "../state/StudyProvider";
import { AirframeDimensions } from "../ui/AirframeDimensions";
import { AirfoilPanel } from "../ui/AirfoilPanel";
import { useBalanceAlerts } from "../ui/BalanceAlerts";
import { useClearanceAlert } from "../ui/ClearanceAlert";
import { ChordGraph } from "../ui/ChordGraph";
import { CruiseLift, useCruiseLift } from "../ui/CruiseLift";
import { ButtonLink } from "../ui/controls";
import {
  DesignViews,
  isSolid,
  viewShowing,
  type View,
} from "../ui/DesignViews";
import { FigureNote } from "../../components/chart/DragPart";
import { FieldGroups } from "../ui/FieldGroups";
import { MaterialPicker } from "../ui/MaterialPicker";
import { ReferenceNote } from "../ui/ReferenceNote";
import { ResizeWing } from "../ui/ResizeWing";
import { PanelSection, StepFrame } from "../ui/StepFrame";
import { Unavailable } from "../ui/Unavailable";

const shown = (
  value: number | null | undefined,
  decimals: number,
  unit = ""
) =>
  value === null || value === undefined
    ? null
    : `${toText(value, decimals)}${unit}`;

export function DesignStep() {
  const { study, starts } = useStudy();
  const { draft } = study;
  const geometry = useMemo(() => geometryOf(draft), [draft]);
  const drawn = useMemo(() => geometryOf(starts.preview), [starts]);
  const [view, setView] = useState<{ name: View }>({ name: "3D" });
  const refit = () => setView({ name: view.name });
  const parent = hasChanges(study)
    ? revisionOf(study, draft.parent)
    : undefined;
  const ghost = useMemo(
    () => (parent ? geometryOf(parent.draft) : undefined),
    [parent]
  );
  // The lift is slow to solve, so it may trail behind an entry being dragged.
  const cruise = useCruiseLift(useDeferredValue(geometry));
  const clearance = useClearanceAlert(drawn);
  const balance = useBalanceAlerts({ motors: true });
  const [section, setSection] = useState("aircraft");
  const groups = designGroups(starts.preview).filter(
    ({ title }) => title !== "Body"
  );
  const group = groups.find(({ title }) => title === section);
  const chosen = readChoice(draft, LAYOUT);
  const drawable = Boolean(chosen && drawn.wing);
  const provisional = openStarts(draft, starts, "design").length > 0;

  let figure = (
    <Unavailable>
      {breakConflict(draft) ??
        "Enter the wing outline, span, chords and sweep to draw the aircraft."}
    </Unavailable>
  );
  if (!chosen)
    figure = (
      <Unavailable>
        <p className="m-0 mb-4">
          The layout decides which surfaces need dimensions.
        </p>
        <ButtonLink to={`/drones/${study.id}/layout`}>
          Choose a layout
        </ButtonLink>
      </Unavailable>
    );
  else if (drawable)
    figure = (
      <>
        <DesignViews
          geometry={drawn}
          parent={ghost}
          view={view}
          onView={setView}
          lift={cruise.curves}
          marks={cruise.marks}
        />
        {isSolid(view.name) ? null : <FigureNote provisional={provisional} />}
      </>
    );

  const wing = groups[0].title;
  const panels: Partial<Record<string, ReactNode>> = {
    aircraft: (
      <>
        <div className="py-2">
          <ReferenceNote onResize={refit} />
          <MaterialPicker />
          {drawable ? <ResizeWing onResize={refit} /> : null}
        </div>
        {drawable ? (
          <PanelSection title="Outside dimensions">
            <AirframeDimensions hasBody={Boolean(drawn.body)} />
          </PanelSection>
        ) : null}
        {drawable && parent ? (
          <PanelSection>
            <p className="m-0 text-small text-ink-muted">
              The dashed outline is revision {revisionLabel(study, parent.id)}.
            </p>
          </PanelSection>
        ) : null}
      </>
    ),
    [wing]:
      geometry.wing && geometry.areaM2 !== null ? (
        <PanelSection
          title="Chord along half the span"
          hint={{
            label: "Chord along half the span",
            body: "The chord from the root to the tip, against an ellipse of the same area. The ellipse has the least induced drag.",
          }}
        >
          <ChordGraph wing={geometry.wing} areaM2={geometry.areaM2} />
        </PanelSection>
      ) : null,
    airfoil: <AirfoilPanel geometry={geometry} />,
    lift: <CruiseLift cruise={cruise} />,
  };

  return (
    <StepFrame
      step="design"
      title="Design"
      sections={{
        options: [
          { id: "aircraft", label: "Aircraft" },
          ...groups.map(({ title, fields }) => ({
            id: title,
            label: title,
            fields,
          })),
          { id: "airfoil", label: "Airfoil", fields: [AIRFOIL] },
          ...(cruise.lattice ? [{ id: "lift", label: "Lift" }] : []),
        ],
        value: group || ["airfoil", "lift"].includes(section) ? section : "aircraft",
        onChange: setSection,
      }}
      alerts={
        clearance || balance ? (
          <>
            {clearance}
            {balance}
          </>
        ) : null
      }
      bleed={drawable && drawn.thickness !== null && isSolid(view.name)}
      summary={[
        { label: "Wing area", value: shown(geometry.areaM2, 3, " m²") },
        ...(chosen === "canard" || chosen === "tandem"
          ? [
              {
                label:
                  chosen === "tandem"
                    ? "Area of both wings"
                    : "Wing and foreplane area",
                value: shown(geometry.liftingM2, 3, " m²"),
              },
            ]
          : []),
        { label: "Aspect ratio", value: shown(geometry.aspectRatio, 2) },
        ...(hasWinglets(draft)
          ? [
              {
                label: "Aspect ratio with winglets",
                value: shown(geometry.effectiveAspect, 2),
              },
            ]
          : []),
        { label: "Mean chord", value: shown(geometry.mac?.chord, 3, " m") },
        { label: "Wetted area", value: shown(geometry.wettedM2, 3, " m²") },
      ]}
      rail={
        group ? (
          <FieldGroups
            groups={[group]}
            onEdit={(id) => {
              const name = viewShowing(id, view.name);
              if (name !== view.name) setView({ name });
            }}
          />
        ) : null
      }
      after={panels[section] ?? (group ? null : panels.aircraft)}
    >
      {figure}
    </StepFrame>
  );
}
