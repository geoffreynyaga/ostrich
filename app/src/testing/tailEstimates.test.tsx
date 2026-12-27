import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import type { ComponentType } from "react";

import { useLayout } from "../containers/aircraftLayout/useLayout";
import Elevator from "../containers/control/elevator/Elevator";
import Rudder from "../containers/control/rudder/Rudder";
import * as a from "../domain/atoms";

vi.mock("plotly.js-basic-dist", () => ({ default: {} }));
vi.mock("react-plotly.js/factory", () => ({
  __esModule: true,
  default: () => () => null,
}));

beforeEach(() => window.localStorage.clear());

interface Surface {
  part: string;
  Sheet: ComponentType;
  aspect: { id: string; label: string; atom: a.ProvisionalAtom };
  taper: { id: string; label: string; atom: a.ProvisionalAtom };
  area: { id: string; atom: a.ProvisionalAtom };
}

const TAILPLANE: Surface = {
  part: "tail",
  Sheet: Elevator,
  aspect: {
    id: "el-horizontalTailAspectRatio",
    label: "Tailplane aspect ratio",
    atom: a.horizontalTailAspectRatioAtom,
  },
  taper: {
    id: "el-horizontalTailTaper",
    label: "Tailplane taper",
    atom: a.horizontalTailTaperAtom,
  },
  area: { id: "el-horizontalTailAreaM2", atom: a.horizontalTailAreaM2Atom },
};

const FIN: Surface = {
  part: "fin",
  Sheet: Rudder,
  aspect: {
    id: "ru-verticalTailAspectRatio",
    label: "Fin aspect ratio",
    atom: a.verticalTailAspectRatioAtom,
  },
  taper: {
    id: "ru-verticalTailTaper",
    label: "Fin taper",
    atom: a.verticalTailTaperAtom,
  },
  area: { id: "ru-verticalTailAreaM2", atom: a.verticalTailAreaM2Atom },
};

/** The control sheet and what the layout still waits for, on one design. */
function open({ part, Sheet, area }: Surface, type = "GA_Twin") {
  const store = createStore();
  store.set(a.aircraftTypeAtom, type);
  store.set(area.atom, 5.302593181871234);
  let waiting: string[] = [];
  function Waiting() {
    const { sections } = useLayout("tail-estimates");
    waiting = sections
      .find(({ id }) => id === part)!
      .missing.map(({ label }) => label);
    return null;
  }
  const { container } = render(
    <Provider store={store}>
      <Sheet />
      <Waiting />
    </Provider>
  );
  return {
    store,
    waiting: () => waiting,
    entry: (id: string) => container.querySelector<HTMLInputElement>(`#${id}`)!,
    confirm: (label: string) =>
      screen.queryByRole("button", { name: `Confirm ${label}`, hidden: true }),
  };
}

describe.each([
  { name: "the tailplane on Elevator", surface: TAILPLANE },
  { name: "the fin on Rudder", surface: FIN },
])("$name", ({ surface }) => {
  const { aspect, taper, area } = surface;

  it("marks the aspect ratio and taper as estimates until they are confirmed", () => {
    const { store, waiting, entry, confirm } = open(surface);
    const shown = [aspect, taper].map(({ id }) => entry(id).value);

    for (const { id, label } of [aspect, taper]) {
      expect(entry(id)).toHaveAttribute("data-waiting", "true");
      expect(confirm(label)).not.toBeNull();
    }
    expect(waiting()).toHaveLength(2);

    fireEvent.click(confirm(aspect.label)!);
    expect(waiting()).toHaveLength(1);
    fireEvent.click(confirm(taper.label)!);
    expect(waiting()).toEqual([]);

    expect([aspect, taper].map(({ id }) => entry(id).value)).toEqual(shown);
    for (const { id, label } of [aspect, taper]) {
      expect(entry(id)).toHaveAttribute("data-waiting", "false");
      expect(confirm(label)).toBeNull();
    }

    act(() => store.set(a.aircraftTypeAtom, "SailPlane_Unpowered"));
    expect([aspect, taper].map(({ id }) => entry(id).value)).toEqual(shown);
  });

  it.each(["GA_Twin", "Homebuilt_Composite", "Jet_Fighter", "SailPlane_Powered"])(
    "shows the layout's own estimates for a %s",
    (type) => {
      const { waiting, entry } = open(surface, type);
      expect(waiting()).toEqual([
        `aspect ratio (estimate ${entry(aspect.id).value})`,
        `taper (estimate ${entry(taper.id).value})`,
      ]);
    }
  );

  it("lists what is left to confirm at the top of the sheet", () => {
    const { waiting } = open(surface);
    fireEvent.click(screen.getByRole("button", { name: /^Confirm all \d+$/ }));
    expect(waiting()).toEqual([]);
    expect(screen.queryByText(/to confirm$/)).toBeNull();
  });

  it("rounds the area it shows and keeps the stored value", () => {
    const { store, entry } = open(surface);
    fireEvent.focus(entry(area.id));
    fireEvent.blur(entry(area.id));
    expect(entry(area.id).value).toBe("5.303");
    expect(store.get(area.atom)).toBe(5.302593181871234);
  });
});

it("rounds the crosswind arm it shows", () => {
  const { entry } = open(FIN);
  expect(entry("ru-crosswindArmM").value).toBe("2.315");
});
