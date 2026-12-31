import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { Provider, createStore } from "jotai";

import { PartSection } from "../containers/aircraftLayout/PartSection";
import { useLayout } from "../containers/aircraftLayout/useLayout";
import Elevator from "../containers/control/elevator/Elevator";
import Rudder from "../containers/control/rudder/Rudder";
import * as a from "../domain/atoms";

vi.mock("plotly.js-basic-dist", () => ({ default: {} }));
vi.mock("react-plotly.js/factory", () => ({
  __esModule: true,
  default: () => () => null,
}));

/** What the layout lists for the tail and the fin. */
function LayoutParts() {
  const { sections } = useLayout("tail-estimates");
  return sections
    .filter(({ id }) => id === "tail" || id === "fin")
    .map((section) => (
      <PartSection key={section.id} section={section} open onToggle={() => {}} />
    ));
}

const SHAPES = [
  "Tailplane aspect ratio",
  "Tailplane taper",
  "Fin aspect ratio",
  "Fin taper",
];

test("tail shape estimates match the layout, and confirming them on the control sheets settles both", () => {
  window.localStorage.clear();
  const store = createStore();
  store.set(a.aircraftTypeAtom, "GA_Twin");
  store.set(a.horizontalTailAreaM2Atom, 5.302593181871234);
  store.set(a.verticalTailAreaM2Atom, 3.2);
  render(
    <Provider store={store}>
      <Elevator />
      <Rudder />
      <section aria-label="Layout">
        <LayoutParts />
      </section>
    </Provider>
  );
  const layout = within(screen.getByRole("region", { name: "Layout" }));
  const waiting = () => layout.queryAllByText(/\(estimate /);
  const entry = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
  const shown = () => SHAPES.map((label) => entry(label).value);
  const estimates = shown();

  const [tailplane, fin] = waiting().map(({ textContent }) => textContent);
  const listed = (aspect: string, taper: string) =>
    `aspect ratio (estimate ${aspect}) and taper (estimate ${taper})`;
  expect(tailplane).toBe(listed(estimates[0], estimates[1]));
  expect(fin).toBe(listed(estimates[2], estimates[3]));

  for (const label of SHAPES) {
    expect(entry(label)).toHaveAccessibleDescription("Estimate.");
    fireEvent.click(
      screen.getByRole("button", { name: `Confirm ${label}`, hidden: true })
    );
    expect(entry(label)).not.toHaveAccessibleDescription("Estimate.");
  }
  expect(waiting()).toEqual([]);

  // A confirmed shape no longer follows the class, and leaving a rounded entry keeps its value.
  act(() => store.set(a.aircraftTypeAtom, "SailPlane_Unpowered"));
  expect(shown()).toEqual(estimates);
  const area = screen.getByLabelText(/^Tailplane area/);
  fireEvent.focus(area);
  fireEvent.blur(area);
  expect(area).toHaveValue("5.303");
  expect(store.get(a.horizontalTailAreaM2Atom)).toBe(5.302593181871234);
});
