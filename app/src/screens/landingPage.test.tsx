import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider, createStore } from "jotai";
import { configure, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

import { aircraftTypeAtom, projectNameAtom } from "../domain/atoms";
import { createStudy } from "../drones/model/study";
import { setStudyStore } from "../drones/storage/studyStore";
import { memoryStudyStore } from "../drones/tests/memoryStudyStore";
import LandingPage from "./landingPage";

vi.mock("plotly.js-basic-dist", () => ({ default: {} }));
vi.mock("react-plotly.js/factory", () => ({
  __esModule: true,
  default: () => () => null,
}));

// The first visit to a sheet loads its code.
configure({ asyncUtilTimeout: 10_000 });
afterEach(() => setStudyStore(null));

/** Opens the app as a browser does, with only what was saved. */
const open = (path: string, store = createStore()) =>
  render(
    <Provider store={store}>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={[path]}>
          <LandingPage />
        </MemoryRouter>
      </QueryClientProvider>
    </Provider>
  );

test("a project is created with its mission, saved, and deleted without affecting a drone study", async () => {
  const user = userEvent.setup();
  setStudyStore(
    memoryStudyStore([
      createStudy("Survey VTOL", { launch: "vtol", layout: "conventional" }),
    ]).store
  );

  const creating = open("/projects/create");
  await user.type(screen.getByLabelText("Name this aircraft"), "  Kestrel  ");
  await user.click(screen.getByRole("button", { name: "Choose a category" }));
  await user.click(await screen.findByRole("radio", { name: /Single engine/i }));
  await user.click(screen.getByRole("button", { name: "Set the mission" }));
  const range = screen.getByLabelText(/^Range/, { selector: "input" });
  await user.clear(range);
  expect(screen.getByRole("button", { name: "Create aircraft" })).toBeDisabled();
  await user.type(range, "800");
  await user.selectOptions(screen.getByLabelText(/^Obstacle height/), "35");
  await user.click(screen.getByRole("button", { name: "Create aircraft" }));
  expect(
    await screen.findByRole("heading", { level: 1, name: /methods land within/ })
  ).toBeVisible();
  expect(screen.getByLabelText(/range/i, { selector: "input" })).toHaveValue("800");
  creating.unmount();

  const reopened = open("/projects");
  expect(await screen.findByRole("heading", { name: "Survey VTOL" })).toBeVisible();
  await user.click(screen.getByRole("link", { name: "Kestrel" }));
  await screen.findByRole("heading", { level: 1, name: /methods land within/ });
  await user.click(screen.getByRole("button", { name: /^Performance/ }));
  await user.click(screen.getByRole("link", { name: "Takeoff" }));
  expect(
    await screen.findByLabelText(/^Obstacle height/, { selector: "input, select" })
  ).toHaveValue("35");
  reopened.unmount();

  const deleting = open("/projects");
  await user.click(await screen.findByRole("button", { name: "Delete Kestrel" }));
  await user.click(screen.getByRole("button", { name: "Confirm delete Kestrel" }));
  deleting.unmount();

  const afterAircraft = open("/projects");
  await user.click(await screen.findByRole("button", { name: "Delete Survey VTOL" }));
  expect(screen.queryByRole("heading", { name: "Kestrel" })).toBeNull();
  await user.click(
    screen.getByRole("button", { name: "Confirm delete Survey VTOL" })
  );
  afterAircraft.unmount();

  open("/projects");
  expect(await screen.findByText(/No projects yet/)).toBeVisible();
}, 60_000);

test("a design saved before the project list existed is still listed", async () => {
  const store = createStore();
  store.set(projectNameAtom, "Legacy Glider");
  store.set(aircraftTypeAtom, "SailPlane_Unpowered");
  const first = open("/projects", store);
  await screen.findByRole("heading", { name: "Legacy Glider" });
  first.unmount();

  open("/projects");
  expect(
    await screen.findByRole("link", { name: "Legacy Glider" })
  ).toHaveAttribute("href", "/projects/legacy-glider/mtow");
  expect(screen.getByText(/sailplane/i)).toBeVisible();
});
