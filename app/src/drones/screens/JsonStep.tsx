import { DesignFileView } from "../../components/DesignFile";
import { useStudyFile } from "../state/useStudyFile";
import { StepFrame } from "../ui/StepFrame";

/** The study file, which the list of studies can import. */
export function JsonStep() {
  return (
    <StepFrame step="json" title="Study file">
      <DesignFileView {...useStudyFile()} />
    </StepFrame>
  );
}
