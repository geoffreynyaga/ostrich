import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, expect, test, vi } from "vitest";

import { SheetShell } from "../../../components/sheet/SheetFrame";
import AircraftLayout from "../AircraftLayout";
import type { Field, Layout, Section, ViewportProps } from "../types";

const state = vi.hoisted(() => ({ layout: null as unknown, asked: "" }));

vi.mock("../useLayout", () => ({
  useLayout: (projectId: string) => {
    state.asked = projectId;
    return state.layout;
  },
}));
vi.mock("../Viewport", () => ({
  Viewport: ({ view, selected, onSelect }: ViewportProps) => (
    <button type="button" onClick={() => onSelect("wing")}>
      {JSON.stringify({ ...view, selected })}
    </button>
  ),
}));

const section = (over: Partial<Section>): Section => ({
  id: "wing",
  label: "Wing",
  ready: true,
  missing: [],
  facts: [],
  notes: [],
  fields: [],
  ...over,
});

const open = (over: Partial<Layout>) => {
  const setFinish = vi.fn();
  state.layout = {
    sections: [],
    finish: null,
    setFinish,
    warnings: [],
    scene: {},
    ...over,
  };
  render(
    <SheetShell.Provider value={{ href: (path) => `/projects/kestrel/${path}` }}>
      <MemoryRouter initialEntries={["/projects/kestrel/aircraft-layout"]}>
        <Routes>
          <Route
            path="/projects/:id/aircraft-layout"
            element={<AircraftLayout />}
          />
        </Routes>
      </MemoryRouter>
    </SheetShell.Provider>
  );
  return setFinish;
};

const drawing = () => screen.findByRole("button", { name: /"camera"/ });

beforeEach(() => {
  state.asked = "";
});

test("an empty layout says where each missing size is settled", async () => {
  const set = vi.fn();
  open({
    sections: [
      section({
        ready: false,
        missing: [{ path: "sref", label: "Aspect ratio" }],
      }),
      section({
        id: "body",
        label: "Fuselage",
        ready: false,
        fields: [
          { id: "length", label: "Length", unit: "m", value: "", hint: "Nose to tail.", set },
          { id: "offset", label: "Offset", unit: "m", value: "", hint: "Optional shift.", set },
        ],
      }),
    ],
  });
  expect(state.asked).toBe("kestrel");
  expect(
    screen.getByRole("heading", { name: "No parts can be drawn yet" })
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Wing area" })).toHaveAttribute(
    "href",
    "/projects/kestrel/sref"
  );

  const start = screen.getByRole("region", { name: "Where to begin" });
  await userEvent.click(within(start).getByRole("button", { name: "Fuselage" }));
  expect(screen.getAllByText("Enter a value.")).toHaveLength(1);
  await userEvent.type(screen.getByLabelText(/Length/, { selector: "input" }), "7");
  expect(set).toHaveBeenCalledWith("7");
});

test("a partly drawn aircraft says which sheet the rest waits for", () => {
  open({
    sections: [
      section({ id: "body", label: "Fuselage" }),
      section({
        ready: false,
        missing: [{ path: "sref", label: "wing area" }],
      }),
    ],
  });
  expect(screen.getByText(/Wing is not drawn yet/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Wing Not drawn" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Confirm Wing area" })).toHaveAttribute(
    "href",
    "/projects/kestrel/sref"
  );
});

test("one fault shared by several people is said once", () => {
  const fault = "extends outside the fuselage at the head, shoulders or feet.";
  open({ warnings: [`Pilot 1 ${fault}`, `Passenger 1 ${fault}`] });
  expect(screen.getByText("1 problem in the layout")).toBeInTheDocument();
  expect(
    screen.getByText(/^2 people extend outside the fuselage/)
  ).toBeInTheDocument();
});

test("a part picked in the drawing opens in the list and can be cleared", async () => {
  open({
    sections: [section({ facts: [{ label: "Span", value: "10 m" }] })],
  });
  const row = screen.getByRole("button", { name: "Wing Shown" });
  expect(row).toHaveAttribute("aria-expanded", "false");

  await userEvent.click(await drawing());
  expect(row).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByText("10 m")).toBeInTheDocument();

  await userEvent.click(row);
  expect(await drawing()).toHaveTextContent('"selected":null');

  await userEvent.click(row);
  await userEvent.click(
    screen.getByRole("button", { name: "Clear selection of Wing" })
  );
  expect(row).toHaveAttribute("aria-expanded", "false");
});

test("view controls reach the drawing and choosing a camera reframes it", async () => {
  open({ sections: [section({})] });
  await userEvent.click(screen.getByRole("button", { name: "Top" }));
  await userEvent.click(screen.getByRole("button", { name: "Cutaway" }));
  await userEvent.click(screen.getByRole("button", { name: "Propeller discs" }));
  await userEvent.click(screen.getByRole("button", { name: "Fit to view" }));
  expect(JSON.parse((await drawing()).textContent ?? "")).toEqual({
    camera: "top",
    skin: "open",
    dimensions: true,
    discs: false,
    fit: 2,
    selected: null,
  });
});

test("no finish is chosen until the person picks one", async () => {
  const setFinish = open({ warnings: ["The propeller meets the ground."] });
  expect(screen.getByText("Not chosen")).toBeInTheDocument();
  expect(screen.getByText("1 problem in the layout")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Carbon fibre" }));
  expect(setFinish).toHaveBeenCalledWith("carbon");
});

test("a saved position shows both numbers and goes back to the estimate", async () => {
  const restore = vi.fn();
  open({
    sections: [
      section({
        id: "people",
        label: "Seats",
        stale: {
          values: [
            { label: "First row", saved: "0.685 m", estimate: "3.176 m" },
          ],
          restore,
        },
      }),
    ],
  });
  const seats = screen.getByRole("button", { name: /^Seats/ });
  expect(seats).toHaveTextContent("1 to settle");
  await userEvent.click(seats);
  expect(
    screen.getByText(/Saved 0.685 m, estimate 3.176 m/)
  ).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Use estimates" }));
  expect(restore).toHaveBeenCalledOnce();
});

test("an estimate is confirmed as it stands and comes back when a field is left blank", async () => {
  const set = vi.fn(),
    restore = vi.fn();
  const field = {
    id: "y",
    label: "Root height",
    unit: "m",
    hint: "",
    set,
    restore,
  };
  open({
    sections: [
      section({ fields: [{ ...field, value: "0", estimate: true }] }),
      section({ id: "fin", label: "Fin", fields: [{ ...field, value: "" }] }),
    ],
  });
  const wing = screen.getByRole("button", { name: /^Wing/ });
  expect(wing).toHaveTextContent("1 to settle");
  await userEvent.click(wing);
  await userEvent.click(
    screen.getByRole("button", { name: "Confirm Root height" })
  );
  expect(set).toHaveBeenCalledWith("0");

  await userEvent.click(screen.getByRole("button", { name: /^Fin/ }));
  await userEvent.click(screen.getByPlaceholderText("Not set"));
  expect(restore).not.toHaveBeenCalled();
  await userEvent.tab();
  expect(restore).toHaveBeenCalledOnce();
});

test("confirm all covers only the estimates of the open part", async () => {
  const field = (id: string, over: Partial<Field>) => ({
    id,
    label: id,
    unit: "m",
    value: "1",
    hint: "",
    ...over,
    set: vi.fn(),
  });
  const length = field("Length", { value: "1.371", estimate: true });
  const height = field("Height", { value: "0.554", estimate: true });
  const others = [
    field("Typed", { value: "2" }),
    field("Blank", { value: "" }),
    field("Invalid", { value: "0", estimate: true, error: "Too small" }),
    field("Spare", { value: "", hint: "Optional shift." }),
  ];
  const root = field("Root", { estimate: true });
  open({
    sections: [
      section({
        id: "engines",
        label: "Engines",
        missing: [{ path: "sref", label: "engine count" }],
        fields: [length, ...others, height],
      }),
      section({ fields: [root] }),
    ],
  });
  expect(screen.queryByRole("button", { name: /^Confirm all \d/ })).toBeNull();

  const engines = screen.getByRole("button", { name: /^Engines/ });
  expect(engines).toHaveTextContent("5 to settle");
  await userEvent.click(engines);
  expect(
    screen.getByRole("button", { name: "Confirm Length" })
  ).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Confirm all 2" }));
  expect(length.set.mock.calls).toEqual([["1.371"]]);
  expect(height.set.mock.calls).toEqual([["0.554"]]);
  for (const { set } of [...others, root]) expect(set).not.toHaveBeenCalled();

  await userEvent.click(screen.getByRole("button", { name: /^Wing/ }));
  expect(screen.getByRole("button", { name: "Confirm Root" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^Confirm all \d/ })).toBeNull();
});

test("confirm all parts keeps every estimate that is drawn", async () => {
  const estimate = (id: string) => ({
    id,
    label: id,
    unit: "m",
    value: "1",
    hint: "",
    estimate: true,
    set: vi.fn(),
  });
  const [span, length, height] = ["Span", "Length", "Height"].map(estimate);
  const taper = vi.fn();
  open({
    sections: [
      section({
        fields: [span],
        missing: [
          {
            path: "wing-and-airfoil",
            label: "taper",
            estimated: true,
            confirm: taper,
          },
        ],
      }),
      section({ id: "body", label: "Fuselage", fields: [length] }),
      section({ id: "fin", label: "Fin", ready: false, fields: [height] }),
    ],
  });
  expect(screen.getByText("3 estimates to confirm")).toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("button", { name: "Confirm all parts" })
  );
  for (const { set } of [span, length]) expect(set).toHaveBeenCalledWith("1");
  expect(taper).toHaveBeenCalledOnce();
  expect(height.set).not.toHaveBeenCalled();
});
