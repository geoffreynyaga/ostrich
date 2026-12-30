import { useAtomValue } from "jotai";
import { useMemo } from "react";

import { Hint } from "../../components/sheet/Hint";
import type { Geometry } from "../model/designFields";
import { equipment } from "../model/equipment";
import { rotorWarnings } from "../model/rotorClearance";
import { roughMasses } from "../model/starts";
import { assemblyAtom } from "../state/studySession";
import { useStudy } from "../state/StudyProvider";
import { Notice } from "./controls";

const HINT = {
  label: "Boom and propeller clearance",
  body: "Gaps are measured from above, around each level lift propeller. The layout allows 10% of the propeller radius beyond each tip. Some positions and sizes can still be estimates.",
};

/** Propellers and booms too close to something, or null when all have room. */
export function useClearanceAlert(geometry: Geometry) {
  const { study, starts } = useStudy();
  const result = useAtomValue(assemblyAtom);
  const warnings = useMemo(
    () =>
      rotorWarnings(
        geometry,
        equipment(
          study.draft,
          geometry,
          result.status === "ok" ? result : null,
          false,
          starts.preview,
          roughMasses(starts)
        ).filter(({ kind }) => kind === "motor" || kind === "lift"),
        starts.preview
      ),
    [study.draft, geometry, result, starts]
  );
  if (!warnings.length) return null;
  return (
    <Notice
      key="clearance"
      title={
        <>
          Not enough clearance
          <Hint inputId="clearance-alert" spec={HINT} />
        </>
      }
    >
      <dl className="m-0 flex flex-col gap-2.5">
        {warnings.map(({ parts, problem }) => (
          <div key={parts + problem}>
            <dt className="text-ink">{parts}</dt>
            <dd className="m-0 text-small text-ink-muted">{problem}</dd>
          </div>
        ))}
      </dl>
    </Notice>
  );
}
