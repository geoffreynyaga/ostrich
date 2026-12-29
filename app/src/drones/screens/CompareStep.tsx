import { controlSurfaces } from "../model/controlSurfaces";
import { geometryOf } from "../model/designFields";
import { equipment } from "../model/equipment";
import { useCompareRows } from "../state/useCompareRows";
import { useStudy } from "../state/StudyProvider";
import { CalculationGate } from "../ui/CalculationGate";
import { CompareTable } from "../ui/CompareTable";
import { ButtonLink } from "../ui/controls";
import { PlanView, planReach } from "../ui/PlanView";
import { StepFrame } from "../ui/StepFrame";
import { Unavailable } from "../ui/Unavailable";

/** The current design beside the pinned revisions, drawn at one scale. */
export function CompareStep() {
  const { study } = useStudy();
  const rows = useCompareRows();
  const { result } = rows[0].judged;
  const shapes = rows.map(({ id, label, judged: { draft } }) => {
    const geometry = geometryOf(draft);
    const parts = equipment(draft, geometry, null);
    return { id, label, geometry, controls: controlSurfaces(draft, geometry, parts) };
  });
  const reach = Math.max(
    ...shapes
      .filter(({ geometry }) => geometry.wing)
      .map(({ geometry }) => planReach(geometry)),
    0
  );

  if (rows.length === 1)
    return (
      <StepFrame step="compare" title="Compare">
        <Unavailable>
          <p className="m-0 mb-4">
            Pin a revision to see it beside the current design.
          </p>
          <ButtonLink to={`/drones/${study.id}/revisions`}>
            Go to Revisions
          </ButtonLink>
        </Unavailable>
      </StepFrame>
    );
  return (
    <StepFrame step="compare" title="Compare">
      <ul
        aria-label="Plan views at one scale"
        className="m-0 grid list-none grid-cols-2 gap-x-8 gap-y-6 p-0 md:grid-cols-3"
      >
        {shapes.map(({ id, label, geometry, controls }) => (
          <li key={id}>
            <PlanView
              geometry={geometry}
              controls={controls}
              reach={reach}
              label={`${label} from above`}
            />
            <p className="m-0 mt-2 text-center font-medium text-ink">{label}</p>
          </li>
        ))}
      </ul>
      {result.status === "ok" ? (
        <CompareTable rows={rows} draft={study.draft} />
      ) : (
        <CalculationGate result={result} />
      )}
    </StepFrame>
  );
}
