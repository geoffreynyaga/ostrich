import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, Navigate, Route, Routes, useParams } from "react-router-dom";

import { optionLabel, readChoice } from "../model/fields";
import { LAYOUT } from "../model/layoutFields";
import { ROLE } from "../model/missionFields";
import { StudyProvider, useStudy } from "../state/StudyProvider";
import { studyKeys } from "../state/studyKeys";
import { getStudyStore, StudyUnreadableError } from "../storage/studyStore";
import { Button, ButtonLink, Notice } from "../ui/controls";
import { downloadJson } from "../ui/download";
import { StudyHeader } from "../ui/StudyHeader";
import { SaveProblem } from "../ui/SaveStatus";
import { StepNav } from "../ui/StepNav";
import { LocalLinkBanner } from "../ui/LocalLinkBanner";
import { ImportStudy } from "../ui/ImportStudy";
import { AgentHandoffStep } from "./AgentHandoffStep";
import { LaunchStep } from "./LaunchStep";
import { LayoutStep } from "./LayoutStep";
import { MissionStep } from "./MissionStep";
import { RangeStep } from "./RangeStep";
import { AltitudeStep } from "./AltitudeStep";
import { TimeStep } from "./TimeStep";
import { PayloadStep } from "./PayloadStep";
import { ReviewStep } from "./ReviewStep";
import { CompareStep } from "./CompareStep";
import { AirfoilStep } from "./AirfoilStep";
import { DesignStep } from "./DesignStep";
import { FuselageStep } from "./FuselageStep";
import { EquipmentStep } from "./EquipmentStep";
import { ExportStep } from "./ExportStep";
import { JsonStep } from "./JsonStep";
import { RevisionsStep } from "./RevisionsStep";
import { SizingStep } from "./SizingStep";
import { AerodynamicsStep } from "./AerodynamicsStep";
import { StabilityStep } from "./StabilityStep";
import { DragStep } from "./DragStep";
import { ConstraintsStep } from "./ConstraintsStep";
import { EnergyStep } from "./EnergyStep";
import { EnvelopeStep } from "./EnvelopeStep";
import { ControlsStep } from "./ControlsStep";
import { CostStep } from "./CostStep";
import { EvidenceStep } from "./EvidenceStep";
import { SensitivityStep } from "./SensitivityStep";
import { ObjectivesStep } from "./ObjectivesStep";
import { SearchStep } from "./SearchStep";
import { ProposalsStep } from "./ProposalsStep";
import { RenameStudy } from "./RenameStudy";

/** The window: a column of steps at its left edge, over the step's drawing. */
function StudioShell({
  header,
  nav,
  children,
}: {
  header: ReactNode;
  nav?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="relative flex min-h-dvh flex-1 flex-col lg:h-dvh lg:min-h-0 lg:flex-none lg:overflow-hidden">
      <div className="z-20 m-3 flex flex-col gap-2 lg:absolute lg:bottom-0 lg:left-0 lg:top-0 lg:w-[212px] lg:[&:not(:hover)]:pointer-events-none lg:[&>*]:pointer-events-auto">
        {header}
        {nav}
      </div>
      {children}
    </div>
  );
}

function StudyScreens() {
  const { study } = useStudy();
  const { draft } = study;
  const about = [LAYOUT, ROLE]
    .map((field) => ({ field, value: readChoice(draft, field) }))
    .filter(({ value }) => value)
    .map(({ field, value }, i) => {
      const label = optionLabel(field, value);
      return i ? label.toLowerCase() : label;
    })
    .join(", ");
  return (
    <StudioShell
      header={
        <StudyHeader>
          <Link
            to={`/drones/${study.id}/name`}
            title="Rename this study"
            className="studio-panel min-w-0 flex-1 px-3 py-[5px] leading-[1.3] no-underline hover:bg-studio-fill focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink"
          >
            <span className="block truncate font-semibold text-ink">
              {study.name}
            </span>
            <span className="block truncate text-small leading-[1.3] text-ink-muted">
              {about || "Drone study"}
            </span>
          </Link>
        </StudyHeader>
      }
      nav={<StepNav />}
    >
      <SaveProblem />
      <LocalLinkBanner />
      <Routes>
        <Route path="launch" element={<LaunchStep />} />
        <Route path="layout" element={<LayoutStep />} />
        <Route path="mission" element={<MissionStep />} />
        <Route path="range" element={<RangeStep />} />
        <Route path="altitude" element={<AltitudeStep />} />
        <Route path="time" element={<TimeStep />} />
        <Route path="payload" element={<PayloadStep />} />
        <Route path="review" element={<ReviewStep />} />
        <Route path="design" element={<DesignStep />} />
        <Route path="airfoil" element={<AirfoilStep />} />
        <Route path="fuselage" element={<FuselageStep />} />
        <Route path="equipment" element={<EquipmentStep />} />
        <Route path="controls" element={<ControlsStep />} />
        <Route path="compare" element={<CompareStep />} />
        <Route path="cost" element={<CostStep />} />
        <Route path="agent" element={<AgentHandoffStep />} />
        <Route path="export" element={<ExportStep />} />
        <Route path="json" element={<JsonStep />} />
        <Route path="revisions" element={<RevisionsStep />} />
        <Route path="sizing" element={<SizingStep />} />
        <Route path="aerodynamics" element={<AerodynamicsStep />} />
        <Route path="stability" element={<StabilityStep />} />
        <Route path="drag" element={<DragStep />} />
        <Route path="constraints" element={<ConstraintsStep />} />
        <Route path="energy" element={<EnergyStep />} />
        <Route path="envelope" element={<EnvelopeStep />} />
        <Route path="evidence" element={<EvidenceStep />} />
        <Route path="sensitivity" element={<SensitivityStep />} />
        <Route path="objectives" element={<ObjectivesStep />} />
        <Route path="search" element={<SearchStep />} />
        <Route path="proposals" element={<ProposalsStep />} />
        <Route path="name" element={<RenameStudy />} />
        <Route path="*" element={<Navigate to="../design" replace />} />
      </Routes>
    </StudioShell>
  );
}

export function StudyWorkspace() {
  const { studyId = "" } = useParams();
  const query = useQuery({
    queryKey: studyKeys.detail(studyId),
    queryFn: () => getStudyStore().get(studyId),
    retry: false,
    refetchOnMount: false,
    refetchOnReconnect: false,
  });

  if (query.data) {
    return (
      <StudyProvider key={query.data.id} record={query.data}>
        <StudyScreens />
      </StudyProvider>
    );
  }

  const unreadable =
    query.error instanceof StudyUnreadableError ? query.error : null;
  let message = "This study could not be read from this browser.";
  if (unreadable) message = unreadable.message;
  else if (query.isSuccess)
    message =
      "There is no study with this link in this browser. Local links only open studies stored on the same device; import the portable study or agent package file to open it here.";

  return (
    <StudioShell header={<StudyHeader />}>
      <main className="m-auto max-w-[560px] p-6">
        {query.isPending ? (
          <p className="text-ink-muted">Opening study</p>
        ) : (
          <Notice
            actions={
              <>
                {unreadable ? (
                  <Button
                    onClick={() =>
                      downloadJson("unreadable-study.json", unreadable.raw)
                    }
                  >
                    Download
                  </Button>
                ) : (
                  <ImportStudy />
                )}
                <ButtonLink to="/drones">All studies</ButtonLink>
              </>
            }
          >
            {message}
          </Notice>
        )}
      </main>
    </StudioShell>
  );
}
