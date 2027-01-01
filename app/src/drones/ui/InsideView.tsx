import { useAtom, useAtomValue } from "jotai";
import { lazy, Suspense, useMemo } from "react";

import { wingPlates, wingTubing } from "../model/assemblyDrawing";
import { drawnLoads, reportedLoads } from "../model/balanceLoads";
import { calloutsOf } from "../model/callouts";
import { controlLines, controlSurfaces } from "../model/controlSurfaces";
import { geometryOf, type Geometry } from "../model/designFields";
import { hasLiftRotors } from "../model/liftSystem";
import { selectedPartAtom } from "../state/layoutView";
import { assemblyAtom } from "../state/studySession";
import { useStudy } from "../state/StudyProvider";
import { useBalanceMarks } from "./BalanceAlerts";
import { LayoutViewBar, useLayoutView } from "./LayoutViewBar";
import { Unavailable } from "./Unavailable";
import { useDetailedModels } from "./useDetailedModels";

const AircraftScene = lazy(() => import("./AircraftScene"));

/** The assembly as Equipment shows it, to look at and not to move. */
export function InsideView({
  geometry,
  roomTop,
}: {
  geometry: Geometry;
  /** Pixels at the top to leave clear, the same as on Equipment. */
  roomTop: number;
}) {
  const { study, starts } = useStudy();
  const { draft } = study;
  const result = useAtomValue(assemblyAtom);
  const layout = useLayoutView();
  const [selected, select] = useAtom(selectedPartAtom);
  const { mark, shortfalls } = useBalanceMarks();
  const [parts] = useMemo(
    () => drawnLoads(draft, result, starts),
    [draft, result, starts]
  );
  const [cg] = useMemo(
    () => reportedLoads(draft, geometryOf(draft), result).cgs,
    [draft, result]
  );
  const models = useDetailedModels(draft, parts);
  const { thickness, body } = geometry;
  if (thickness === null || !geometry.wing)
    return (
      <Unavailable>
        Enter the wing and its section thickness to see the aircraft.
      </Unavailable>
    );
  const controls = controlSurfaces(starts.preview, geometry, parts);
  const tubes = wingTubing(starts.preview, geometry, parts);
  return (
    <>
      <Suspense fallback={null}>
        <AircraftScene
          fixed
          geometry={geometry}
          parts={parts}
          models={models}
          {...layout.scene}
          callouts={
            layout.labels
              ? calloutsOf({
                  parts,
                  controls,
                  tubes,
                  cg,
                  selected,
                  cutM: layout.cutM,
                })
              : undefined
          }
          roomTop={roomTop}
          tubes={tubes}
          ribs={wingPlates(starts.preview, geometry, parts, controls)}
          hinges={controlLines(controls, thickness, body)}
          material={draft.choices.material}
          selected={parts.some(({ id }) => id === selected) ? selected : undefined}
          cg={cg}
          balance={mark}
          shortfalls={shortfalls}
          onSelect={select}
          fallback={
            <Unavailable>This browser cannot draw in 3D.</Unavailable>
          }
        />
      </Suspense>
      <LayoutViewBar
        layout={layout}
        geometry={geometry}
        lifted={hasLiftRotors(draft)}
      />
    </>
  );
}
