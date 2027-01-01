import { useAtom, useSetAtom } from "jotai";
import { ExtrusionEditor } from "../ui/ExtrusionEditor";
import type { Primitive } from "../model/features";
import { PodSketch } from "../ui/PodSketch";
import { useEffect, useMemo, useState } from "react";

import { BODY_SECTIONS } from "../model/bodySections";
import { designGroups, geometryOf, hasSections } from "../model/designFields";
import { toText } from "../model/fields";
import { bodyVolume, bodyWettedArea } from "../model/geometry";
import { editSection, isShaped, type SectionSize } from "../model/sectionEdits";
import { openStarts } from "../model/starts";
import { activeSelectionAtom } from "../state/handoffContext";
import { fuselageDrawingAtom } from "../state/layoutView";
import { useStudy } from "../state/StudyProvider";
import { AirframeView } from "../ui/AirframeView";
import { useBalanceAlerts } from "../ui/BalanceAlerts";
import { useClearanceAlert } from "../ui/ClearanceAlert";
import { BodyProfile } from "../ui/BodyProfile";
import { FeatureEditor } from "../ui/FeatureEditor";
import { ButtonLink } from "../ui/controls";
import { DesignViews, isSolid, type View } from "../ui/DesignViews";
import { useEstimate } from "../ui/Estimate";
import { FigureNote } from "../../components/chart/DragPart";
import { FieldGroups } from "../ui/FieldGroups";
import { useFitBody } from "../ui/FitBody";
import { SectionFigure } from "../ui/SectionFigure";
import { SectionPanel } from "../ui/SectionPanel";
import { InsideView } from "../ui/InsideView";
import { SECTION_ROOM } from "../ui/SectionMenu";
import { PanelSection, StepFrame } from "../ui/StepFrame";
import { Unavailable } from "../ui/Unavailable";
import { ViewBar, ViewChoice } from "../ui/ViewBar";

/** Shows most of the side of a long body, nose to the lower left. */
const BROADSIDE = { yaw: 66, pitch: 24 };

const DRAWINGS = [
  { id: "sections" as const, label: "Cross-sections" },
  { id: "aircraft" as const, label: "Whole aircraft" },
  { id: "inside" as const, label: "Equipment inside" },
];

export function FuselageStep() {
  const { study, starts, update } = useStudy();
  const { draft } = study;
  const { start } = useEstimate(BODY_SECTIONS);
  const { body } = useMemo(() => geometryOf(draft), [draft]);
  const drawn = useMemo(() => geometryOf(starts.preview), [starts]);
  const [view, setView] = useState<{ name: View }>({ name: "3D" });
  const [show, setShow] = useAtom(fuselageDrawingAtom);
  const [picked, setPicked] = useState<number>();
  const [section, setSection] = useState<"body" | "sections">("body");
  const setActiveSelection = useSetAtom(activeSelectionAtom);
  useEffect(() => {
    setActiveSelection({ step: "fuselage", section });
  }, [section, setActiveSelection]);
  const balanceAlerts = useBalanceAlerts({ motors: true });
  const fitBody = useFitBody();
  const clearance = useClearanceAlert(drawn);
  const alerts = [clearance, ...(balanceAlerts ?? []), fitBody].filter(Boolean);
  const groups = designGroups(starts.preview).filter(
    ({ title }) => title === "Body"
  );
  const shaped = isShaped(drawn.body) ? drawn.body : null;
  const drafting = Boolean(shaped && show === "sections");
  const index = shaped
    ? Math.min(
        picked ?? shaped.sections.findIndex(({ width }) => width === 1),
        shaped.sections.length - 1
      )
    : 0;
  const bodyOnly = useMemo(
    () => ({ ...drawn, wing: null, surfaces: [] }),
    [drawn]
  );
  const change = (size: Partial<SectionSize>) =>
    shaped &&
    update((current) => ({
      ...current,
      draft: editSection(current.draft, shaped, index, size),
    }));

  const drawable = drawn.wing !== null && drawn.thickness !== null;
  const noBody = (
    <>
      <p className="m-0 mb-4">
        The body is part of the wing in this layout, or no layout is chosen.
      </p>
      <ButtonLink to={`/drones/${study.id}/layout`}>Choose a layout</ButtonLink>
    </>
  );

  const [selected, select] = useState("2");
  const [workspace, setWorkspace] = useState<"sketch" | "aircraft">("sketch");
  const [sketch, setSketch] = useState<{
    existing?: Primitive;
    hole?: boolean;
  }>();
  const begin = (existing?: Primitive, hole = false) =>
    setSketch({ existing, hole });
  if (sketch)
    return (
      <ExtrusionEditor
        geometry={drawn}
        existing={sketch.existing}
        hole={sketch.hole}
        selected={selected}
        close={(id) => {
          if (id) {
            select(id);
            setWorkspace("sketch");
          }
          setSketch(undefined);
        }}
      />
    );
  const editable = Boolean(drawn.features?.bodies.length);
  if (!groups.length && starts.preview.choices.layout === "flying-wing")
    return (
      <StepFrame
        step="fuselage"
        title="Fuselage"
        rail={
          <FeatureEditor
            geometry={drawn}
            selected={selected}
            select={select}
            begin={begin}
          />
        }
        bleed={
          (!editable || workspace === "aircraft") &&
          drawn.thickness !== null &&
          isSolid(view.name)
        }
      >
        {editable && workspace === "sketch" ? (
          <PodSketch selected={selected} select={select} begin={begin} />
        ) : (
          <DesignViews geometry={drawn} view={view} onView={setView} />
        )}
        {editable && (
          <ViewBar>
            <ViewChoice
              label="Workspace"
              options={[
                { id: "sketch" as const, label: "Edit parts" },
                { id: "aircraft" as const, label: "Aircraft" },
              ]}
              value={workspace}
              onChange={setWorkspace}
            />
          </ViewBar>
        )}
      </StepFrame>
    );
  if (!groups.length)
    return (
      <StepFrame
        step="fuselage"
        title="Fuselage"
        stacked
        bleed={drawable}
        after={drawable ? <PanelSection>{noBody}</PanelSection> : null}
      >
        {drawable ? (
          <InsideView geometry={drawn} roomTop={SECTION_ROOM} />
        ) : (
          <Unavailable>{noBody}</Unavailable>
        )}
      </StepFrame>
    );

  const inside = show === "inside" && drawable;
  const drawings = DRAWINGS.filter(
    ({ id }) => (shaped || id !== "sections") && (drawable || id !== "inside")
  );
  const sectioned = hasSections(starts.preview);

  return (
    <StepFrame
      step="fuselage"
      title="Fuselage"
      alerts={alerts.length ? alerts : null}
      sections={
        sectioned
          ? {
              options: [
                {
                  id: "body",
                  label: "Body",
                  fields: groups[0].fields.filter(
                    ({ id }) => id !== BODY_SECTIONS.id
                  ),
                },
                {
                  id: "sections",
                  label: "Cross-sections",
                  fields: [BODY_SECTIONS],
                },
              ],
              value: section,
              onChange: setSection,
            }
          : undefined
      }
      stacked={inside}
      bleed={
        inside ||
        (!drafting && drawn.thickness !== null && isSolid(view.name))
      }
      summary={[
        {
          label: "Length over diameter",
          value:
            body &&
            toText(body.length / Math.sqrt(body.width * body.height), 1),
        },
        {
          label: "Volume",
          value: body && `${toText(1000 * bodyVolume(body), 1)} L`,
        },
        {
          label: "Wetted area",
          value: body && `${toText(bodyWettedArea(body), 3)} m²`,
        },
      ]}
      rail={
        sectioned && section === "sections" ? null : (
          <>
            <FieldGroups groups={groups} />
            <FeatureEditor geometry={drawn} begin={begin} />
            {body?.firewall && (
              <p className="text-small text-ink-muted">
                The petrol pusher gives the fuselage a flat rear face. The
                drawing blends the aft sections into the engine mount. Confirm
                engine dimensions on Equipment to size the face within the body
                width and height.
              </p>
            )}
          </>
        )
      }
      after={
        sectioned && section === "sections" ? (
          <PanelSection
            title={BODY_SECTIONS.label}
            hint={{
              label: BODY_SECTIONS.label,
              body: BODY_SECTIONS.hint,
              estimate:
                start?.basis ??
                (draft.provisional.includes(BODY_SECTIONS.id)
                  ? "scaled to the current body dimensions."
                  : undefined),
            }}
          >
            <SectionPanel body={drawn.body} index={index} onIndex={setPicked} />
          </PanelSection>
        ) : null
      }
    >
      {shaped && drafting ? (
        <>
          <BodyProfile
            body={shaped}
            rootChord={drawn.wing?.stations[0].chord ?? 0}
            index={index}
            onIndex={(at) => {
              setPicked(at);
              setSection("sections");
            }}
            onChange={change}
          />
          <FigureNote
            provisional={openStarts(draft, starts, "fuselage").length > 0}
          >
            Drag a round handle to change the shape. Click a line to pick
            another cross-section.
          </FigureNote>
          <div className="grid items-center gap-7 md:grid-cols-2">
            <SectionFigure body={shaped} index={index} onChange={change} />
            <AirframeView
              geometry={bodyOnly}
              thickness={drawn.thickness ?? 0}
              start={BROADSIDE}
            />
          </div>
        </>
      ) : inside ? (
        <InsideView
          geometry={drawn}
          roomTop={SECTION_ROOM}
        />
      ) : (
        <DesignViews geometry={drawn} view={view} onView={setView} />
      )}
      {drawings.length > 1 ? (
        <ViewBar>
          <ViewChoice
            label="Drawing"
            options={drawings}
            value={shaped || show !== "sections" ? show : "aircraft"}
            onChange={setShow}
          />
        </ViewBar>
      ) : null}
    </StepFrame>
  );
}
