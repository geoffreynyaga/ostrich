import { useParams } from "react-router-dom";

import { DesignFileView } from "../../components/DesignFile";
import { useProjectFile } from "../../hooks/useProjectFile";

/** The open project's file, as it is stored in this browser. */
export default function ProjectFile() {
  const file = useProjectFile(useParams().id);
  return (
    <main className="flex min-w-0 flex-1 flex-col gap-6 px-1 py-5 lg:min-h-0 lg:overflow-y-auto lg:pl-[28px] lg:pr-4">
      <h1 className="m-0 text-title text-ink">Project file</h1>
      <DesignFileView {...file} />
    </main>
  );
}
