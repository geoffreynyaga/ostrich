import { act, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import * as downloads from "../../components/download";
import * as a from "../../domain/atoms";
import { layoutChoicesKey } from "../../domain/layout/assemble";
import { projectFile } from "../../domain/projectFile";
import { readDesignState } from "../../domain/projectState";
import ProjectDetail from "../projectDetail";
import { useLayout } from "../aircraftLayout/useLayout";

type File = ReturnType<typeof projectFile>;

afterEach(() => vi.restoreAllMocks());

function openProject(name = "Kestrel") {
  const store = createStore();
  const { id } = store.set(a.createProjectAtom, {
    name,
    aircraftType: "GA_Single",
  });
  return { store, id };
}

function confirmWing(store: ReturnType<typeof createStore>) {
  store.set(a.mtowLbAtom, 2500);
  store.set(a.aspectRatioAtom, 8);
  store.set(a.wingLoadingOverrideAtom, 15);
  store.set(a.engineCountAtom, 1);
  store.set(a.selectedEngineAtom, {
    number: 1,
    name: "IO-360-L2A",
    ratedHp: 160,
    rpm: 2400,
    engineType: "piston",
  });
}

const partOf = ({ derived }: File, id: string) =>
  derived.parts.find((part) => part.id === id)!;

function renderAt(path: string, { store, id }: ReturnType<typeof openProject>) {
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[`/projects/${id}/${path}`]}>
        <Routes>
          <Route path="/projects/:id/*" element={<ProjectDetail />} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );
}

test("the file holds the geometry the 3D layout draws", () => {
  const { store, id } = openProject();
  confirmWing(store);
  const { result } = renderHook(() => useLayout(id), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <Provider store={store}>{children}</Provider>
    ),
  });
  const matches = () => {
    const file = projectFile(store.get, id);
    const { finish, ...scene } = result.current.scene;
    expect(file.layout.finish ?? null).toBe(finish);
    expect(
      Object.fromEntries(
        file.derived.parts.flatMap(({ id: part, geometry }) =>
          geometry ? [[part, geometry]] : []
        )
      )
    ).toEqual(scene);
    expect(file.derived.problems).toEqual(result.current.warnings);
    return file;
  };
  expect(partOf(matches(), "gear").geometry).not.toBeNull();

  act(() =>
    result.current.sections
      .find((section) => section.id === "wing")!
      .fields.find((field) => field.id === "y")!
      .set("-0.4")
  );
  act(() => result.current.setFinish("carbon"));
  const edited = matches();
  expect(edited.layout.entries).toEqual({ "wing.y": "-0.4" });
  expect(partOf(edited, "wing").geometry).toMatchObject({ y: -0.4 });
});

test("estimates are marked until they are confirmed, and never stored", () => {
  const { store, id } = openProject();
  confirmWing(store);
  const before = readDesignState();
  const file = projectFile(store.get, id);
  const labels = (at: File, part: string) =>
    partOf(at, part).estimates.map(({ label }) => label);

  expect(labels(file, "body")).toEqual(["Overall length", "Width", "Depth"]);
  expect(labels(file, "wing")).toContain("taper");
  expect(labels(file, "engines")).toContain("engine selection");
  for (const { estimates } of file.derived.parts)
    for (const estimate of estimates) {
      expect(estimate.basis).toBeTruthy();
      expect(estimate.value).not.toBeNaN();
    }
  expect(readDesignState()).toEqual(before);
  expect(window.localStorage.getItem(layoutChoicesKey(id))).toBeNull();

  store.set(a.taperRatioAtom, 0.5);
  store.set(a.fuselageLengthOverrideMAtom, 7.5);
  const settled = projectFile(store.get, id);
  expect(labels(settled, "wing")).not.toContain("taper");
  expect(labels(settled, "body")).toEqual(["Width", "Depth"]);
  expect(partOf(settled, "body").geometry).toMatchObject({ length: 7.5 });
});

test("a nacelle sized from thrust is marked as an estimate", () => {
  const { store, id } = openProject();
  confirmWing(store);
  store.set(a.selectedEngineAtom, {
    number: 2,
    name: "Test turbofan",
    ratedHp: 0,
    rpm: 0,
    engineType: "turbofan",
    thrustLbf: 3000,
  });
  const engines = partOf(projectFile(store.get, id), "engines");
  expect(engines.geometry).not.toBeNull();
  expect(engines.estimates.map(({ label }) => label)).toEqual(
    expect.arrayContaining(["Nacelle length", "Nacelle diameter"])
  );
});

test("a part that is not drawn says what it waits for", () => {
  const { store, id } = openProject();
  expect(partOf(projectFile(store.get, id), "body")).toMatchObject({
    geometry: null,
    waitingFor: expect.arrayContaining(["takeoff weight for length"]),
  });
});

test("the file leaves out other projects", () => {
  const store = createStore();
  const create = (name: string) =>
    store.set(a.createProjectAtom, { name, aircraftType: "GA_Single" });
  const first = create("Kestrel");
  store.set(a.crewedPropulsionAtom, {
    electric: true,
    fields: {},
  });
  const second = create("Falcon");
  store.set(a.crewedPropulsionAtom, { electric: false, fields: {} });

  const file = projectFile(store.get, second.id);
  expect(file.project).toEqual(second);
  expect(file.design["design:crewed-propulsion"]).toEqual({
    electric: false,
    fields: {},
  });
  expect(JSON.stringify(file)).not.toContain(first.id);
  store.set(a.activateProjectAtom, first.id);
  expect(
    projectFile(store.get, first.id).design["design:crewed-propulsion"]
  ).toEqual({ electric: true, fields: {} });
});

test("the download holds the latest edit", async () => {
  const user = userEvent.setup();
  const save = vi.spyOn(downloads, "downloadJson").mockImplementation(() => {});
  const project = openProject();
  renderAt("json", project);
  await screen.findByRole("heading", { level: 1, name: "Project file" });
  act(() => confirmWing(project.store));
  await user.click(screen.getByRole("button", { name: "Download JSON" }));

  const [filename, value] = save.mock.calls[0];
  expect(filename).toBe("Kestrel.json");
  expect((value as File).design["design:mtowLb"]).toBe(2500);
  expect(partOf(value as File, "wing").geometry).not.toBeNull();
});

test("the page shows, copies and downloads the whole file", async () => {
  const user = userEvent.setup();
  const save = vi.spyOn(downloads, "downloadJson").mockImplementation(() => {});
  const project = openProject();
  confirmWing(project.store);
  renderAt("json", project);
  expect(
    await screen.findByRole("heading", { level: 1, name: "Project file" })
  ).toBeVisible();
  expect(screen.getByText('"derived":')).toBeVisible();
  expect(screen.getByRole("link", { name: "View JSON" })).toHaveAttribute(
    "aria-current",
    "page"
  );

  await user.click(screen.getByRole("button", { name: "Copy" }));
  expect(await screen.findByText("Copied")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Download file" }));
  expect(JSON.parse(await navigator.clipboard.readText())).toEqual(
    save.mock.calls[0][1]
  );
});
