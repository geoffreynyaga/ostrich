import { useAtomValue } from "jotai";
import { lazy, Suspense, useMemo, useRef, useState } from "react";

import { controlLines, controlSurfaces } from "../model/controlSurfaces";
import type { Geometry } from "../model/designFields";
import { dragHandles } from "../model/dragHandles";
import { equipment } from "../model/equipment";
import { writeChoices } from "../model/fields";
import type { Point } from "../model/mesh";
import { rotorWarnings } from "../model/rotorClearance";
import { roughMasses } from "../model/starts";
import { assemblyAtom } from "../state/studySession";
import { useStudy } from "../state/StudyProvider";
import { AirframeView } from "./AirframeView";
import { useBalanceMarks } from "./BalanceAlerts";
import type { LiftCurve, SceneCamera } from "./AircraftScene";
import { DesignFigure } from "./DesignFigure";
import type { Place } from "./sceneSky";
import { Button } from "./controls";
import { DetailedModels } from "./DetailedModels";
import { downloadFile } from "./download";
import { Unavailable } from "./Unavailable";
import { useDetailedModels } from "./useDetailedModels";
import { ViewBar, ViewChoice, ViewToggles } from "./ViewBar";

const AircraftScene = lazy(() => import("./AircraftScene"));

export type View = "3D" | "Top" | "Side" | "Front" | "Photo";

const PLACES: { id: Place; label: string }[] = [
  { id: "desert", label: "Desert" },
  { id: "clouds", label: "Clouds" },
];

const VIEWS = (["3D", "Top", "Side", "Front", "Photo"] as const).map((id) => ({
  id,
  label: id,
}));

/** Dimensions that make no difference to the view from the top. */
const HIDDEN_FROM_TOP =
  /^(dihedral|outerDihedral|panel\dDihedral|thickness|bodyHeight|finSpan|wingletHeight)$/;
/** Dimensions that do make a difference to the front view. */
const SHOWN_IN_FRONT =
  /^(dihedral|outerDihedral|panel\dDihedral|bodyWidth|bodyHeight|thickness|wingletHeight|rootChord|tipChord|break\d?Chord|span|\w+Span)$/;

/** The same view, or the 3D one when `view` cannot show a change to `id`. */
export function viewShowing(id: string, view: View): View {
  if (view === "Top" && HIDDEN_FROM_TOP.test(id)) return "3D";
  return view === "Front" && !SHOWN_IN_FRONT.test(id) ? "3D" : view;
}

/** Views drawn as a solid, which fill the window. */
export const isSolid = (view: View) => view !== "Top" && view !== "Front";

/** The aircraft in one of four views, with the buttons to change it. */
export function DesignViews({
  geometry,
  parent,
  view,
  onView,
  lift,
  marks,
}: {
  geometry: Geometry;
  parent?: Geometry;
  /** Lift in cruise, once the entries it needs are settled. */
  lift?: LiftCurve[] | null;
  marks?: { at: Point; text: string }[];
  view: { name: View };
  onView: (view: { name: View }) => void;
}) {
  const { study, starts, update } = useStudy();
  const result = useAtomValue(assemblyAtom);
  const [dimensions, setDimensions] = useState(true);
  const [propellers, setPropellers] = useState(true);
  const [lifting, setLifting] = useState(true);
  const [handling, setHandling] = useState(true);
  const [place, setPlace] = useState<Place>("desert");
  const camera = useRef<SceneCamera>(null);
  const photo = view.name === "Photo";
  const handles = useMemo(
    () => dragHandles(starts.preview, geometry),
    [starts, geometry]
  );
  const motors = useMemo(
    () =>
      equipment(
        study.draft,
        geometry,
        result.status === "ok" ? result : null,
        false,
        starts.preview,
        roughMasses(starts)
      ).filter(({ kind }) => kind === "motor" || kind === "lift"),
    [study.draft, geometry, result, starts]
  );
  const models = useDetailedModels(study.draft, motors);
  const warnings = useMemo(
    () => rotorWarnings(geometry, motors, starts.preview),
    [geometry, motors, starts.preview]
  );
  const { check, mark, shortfalls } = useBalanceMarks();
  const cg = check?.cgs[0] ?? null;
  const { thickness } = geometry;
  const controls = useMemo(
    () => controlSurfaces(starts.preview, geometry, motors),
    [starts, geometry, motors]
  );
  const solid = isSolid(view.name);

  let figure = (
    <Unavailable>
      Enter the section thickness to see the aircraft in 3D.
    </Unavailable>
  );
  if (view.name === "Top" || view.name === "Front")
    figure = (
      <DesignFigure
        key={view.name}
        geometry={geometry}
        view={view.name === "Top" ? "plan" : "front"}
        parent={parent}
        cg={cg}
        balance={mark}
        controls={controls}
      />
    );
  else if (thickness !== null)
    figure = (
      <Suspense fallback={null}>
        <AircraftScene
          fixed
          skin="solid"
          material={study.draft.choices.material}
          place={place}
          ref={camera}
          lift={lifting && lift && !photo ? lift : undefined}
          marks={
            lifting
              ? marks?.filter(({ text }) => !mark?.alert || text !== "Balance")
              : undefined
          }
          cg={photo ? null : cg}
          balance={mark}
          shortfalls={shortfalls}
          geometry={geometry}
          hinges={controlLines(controls, thickness, geometry.body)}
          parent={photo ? undefined : parent}
          parts={motors}
          models={models}
          view={view}
          handles={handling ? handles : undefined}
          onHandle={(changes) =>
            update((current) => ({
              ...current,
              draft: writeChoices(current.draft, changes),
            }))
          }
          dimensions={dimensions}
          propellers={propellers}
          fallback={
            <div className="px-4 pt-6 lg:pl-[244px] lg:pr-[340px]">
              <AirframeView
                geometry={geometry}
                thickness={thickness}
                parent={parent}
              />
            </div>
          }
        />
      </Suspense>
    );
  return (
    <>
      {figure}
      {warnings.length > 0 && (
        <div
          role="alert"
          className="absolute inset-x-3 top-3 z-10 mx-auto max-h-[30%] max-w-md overflow-auto rounded-md bg-accent-wash px-3 py-2 text-small text-accent-dark lg:left-[236px] lg:right-[336px]"
        >
          <strong>Check boom and propeller clearance</strong>
          {warnings.map((message) => (
            <div key={message}>{message}</div>
          ))}
          <div>
            The layout allows 10% of the rotor radius beyond each tip. Negative
            gaps indicate overlap in plan view.
          </div>
        </div>
      )}
      <ViewBar>
        <ViewChoice
          label="View"
          options={VIEWS}
          value={view.name}
          onChange={(name) => onView({ name })}
        />
        {photo ? (
          <>
            <ViewChoice
              label="Taken over"
              options={PLACES}
              value={place}
              onChange={setPlace}
            />
            <Button
              onClick={async () => {
                const file = await camera.current?.picture();
                if (file) downloadFile(`${study.name}.png`, file);
              }}
            >
              Save picture
            </Button>
          </>
        ) : null}
        {solid && !photo ? (
          <ViewToggles
            label="Shown on the drawing"
            options={[
              { id: "dimensions", label: "Dimensions", on: dimensions },
              { id: "propellers", label: "Propellers", on: propellers },
              { id: "handles", label: "Handles", on: handling },
              ...(lift || marks?.length
                ? [{ id: "lift" as const, label: "Lift", on: lifting }]
                : []),
            ]}
            onChange={(id, on) =>
              ({
                dimensions: setDimensions,
                propellers: setPropellers,
                handles: setHandling,
                lift: setLifting,
              })[id](on)
            }
          />
        ) : null}
        {solid ? <DetailedModels /> : null}
      </ViewBar>
    </>
  );
}
