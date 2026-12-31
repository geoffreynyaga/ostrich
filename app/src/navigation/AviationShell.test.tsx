import { fireEvent, render, screen, within } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import { committedStagesAtom } from "../domain/atoms";
import AviationShell from "./AviationShell";
import { GROUPS } from "./sheets";

function renderAt(path: string, store = createStore()) {
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[`/projects/project1/${path}`]}>
        <Routes>
          <Route
            path="/projects/:id/*"
            element={<AviationShell>the sheet</AviationShell>}
          />
        </Routes>
      </MemoryRouter>
    </Provider>
  );
  return within(screen.getByRole("navigation", { name: "Sheets" }));
}

test("every configured sheet can be reached from the list", () => {
  const nav = renderAt("mtow");
  for (const { label, sheets } of GROUPS) {
    if (sheets.length === 1) {
      expect(nav.getByRole("link", { name: label })).toHaveAttribute(
        "href",
        `/projects/project1/${sheets[0].path}`
      );
      continue;
    }
    const group = nav.getByRole("button", { name: new RegExp(`^${label}`) });
    if (group.getAttribute("aria-expanded") === "false") fireEvent.click(group);
    for (const sheet of sheets)
      expect(
        nav.getByRole("link", { name: new RegExp(`^${sheet.label}(,|$)`) })
      ).toHaveAttribute("href", `/projects/project1/${sheet.path}`);
  }
});

test("opens the group of the current sheet and marks that sheet", () => {
  const nav = renderAt("performance/climb");

  expect(nav.getByRole("link", { name: "Climb" })).toHaveAttribute(
    "aria-current",
    "page"
  );
  expect(nav.queryByRole("link", { name: "Cost" })).toBeNull();
  expect(nav.getByRole("link", { name: "Range and endurance" })).toHaveAttribute(
    "href",
    "/projects/project1/performance/range"
  );
  fireEvent.click(nav.getByRole("button", { name: /^Control/ }));
  expect(nav.getByRole("link", { name: "Rudder" })).toHaveAttribute(
    "href",
    "/projects/project1/control/rudder"
  );
});

test("marks a sheet that later sheets still wait on", () => {
  const store = createStore();
  store.set(committedStagesAtom, (now) => ({ ...now, mtow: true }));
  const nav = renderAt("mtow", store);

  expect(nav.getByRole("link", { name: "Takeoff weight" })).toBeInTheDocument();
  expect(
    nav.getByRole("link", { name: "Wing area, not confirmed" })
  ).toHaveAttribute("href", "/projects/project1/sref");
});
