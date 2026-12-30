import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import DroneWorkspace from "../DroneWorkspace";
import { createStudy, type StudyRecord } from "../model/study";
import { setStudyStore } from "../storage/studyStore";
import { memoryStudyStore } from "./memoryStudyStore";

export const testStudy = (
  choices: Record<string, string> = {}
): StudyRecord => {
  const study = createStudy("Test study");
  return { ...study, version: 1, draft: { ...study.draft, choices } };
};

/** Renders the workspace at `path`, under the study when one is given. */
export function renderDrones(path = "", study?: StudyRecord) {
  const memory = memoryStudyStore(study ? [study] : []);
  setStudyStore(memory.store);
  const entry = study ? `/drones/${study.id}${path}` : `/drones${path}`;
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/drones/*" element={<DroneWorkspace />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
  return { ...view, rows: memory.rows };
}

/** Opens one part of a step from the menu at its top. */
export async function openSection(name: string) {
  const menu = await screen.findByRole("group", { name: "Sections" });
  await userEvent.click(
    within(menu).getByRole("button", { name: new RegExp(`^${name}(,|$)`) })
  );
}
