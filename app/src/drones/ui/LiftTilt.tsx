import { readChoice } from "../model/fields";
import { LIFT_TILT, LIFT_TILT_ANGLE } from "../model/liftTilt";
import { useStudy } from "../state/StudyProvider";
import { ChoiceRows } from "./ChoiceRows";
import { EntryRow } from "./EntryRow";
import { useEstimate } from "./Estimate";
import { LiftTiltFigure } from "./LiftTiltFigure";

export function LiftTilt() {
  const { study } = useStudy();
  const { start } = useEstimate(LIFT_TILT);
  const direction = start?.value ?? readChoice(study.draft, LIFT_TILT);
  return (
    <>
      <ChoiceRows field={LIFT_TILT} />
      <LiftTiltFigure inward={direction !== "outward"} />
      <EntryRow field={LIFT_TILT_ANGLE} />
    </>
  );
}
