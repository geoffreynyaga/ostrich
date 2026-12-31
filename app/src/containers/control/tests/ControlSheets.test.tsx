import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";

import { tailArmFtAtom } from "../../../domain/atoms";
import {
  carriedNumber,
  numberIn,
  readingOf,
  visibleProvenance,
} from "../../../testing/readings";
import Aileron from "../aileron/Aileron";
import Elevator from "../elevator/Elevator";
import Rudder from "../rudder/Rudder";

vi.mock("plotly.js-basic-dist", () => ({ default: {} }));
vi.mock("react-plotly.js/factory", () => ({
  __esModule: true,
  default: () => () => null,
}));

const enter = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label, { selector: "input" }), {
    target: { value },
  });

test("the aileron sheet draws the corrected roll and banks faster with more span", () => {
  const { container } = render(<Aileron />);
  expect(
    screen.getByRole("img", {
      name: "The aircraft banks 30° in 1.87 s, against 1.8 s allowed",
    })
  ).toBeVisible();
  expect(visibleProvenance(container)).toEqual([]);

  const before = numberIn(readingOf("Time to 30°"));
  enter(/^Outboard end/, "0.98");
  expect(numberIn(readingOf("Time to 30°"))).toBeLessThan(before);
});

test("the elevator and rudder sheets both follow the arm chosen on Tail arm", () => {
  const store = createStore();
  const lengthen = () =>
    act(() => store.set(tailArmFtAtom, store.get(tailArmFtAtom) + 4.5));

  const elevator = render(
    <Provider store={store}>
      <Elevator />
    </Provider>
  );
  const load = numberIn(readingOf("Tail load to rotate"));
  lengthen();
  // The load is a download, so a longer arm makes it less negative.
  expect(numberIn(readingOf("Tail load to rotate"))).toBeGreaterThan(load);
  expect(visibleProvenance(elevator.container)).toEqual([]);
  elevator.unmount();

  const rudder = render(
    <Provider store={store}>
      <Rudder />
    </Provider>
  );
  const arm = carriedNumber("Fin arm");
  lengthen();
  expect(carriedNumber("Fin arm")).toBeCloseTo(arm + 4.5 * 0.3048, 2);
  expect(visibleProvenance(rudder.container)).toEqual([]);

  const needed = numberIn(readingOf("Rudder for the crosswind"));
  enter(/^Crosswind kt/, "35");
  expect(numberIn(readingOf("Rudder for the crosswind"))).toBeGreaterThan(
    needed
  );
  enter(/^Largest deflection/, "10");
  expect(
    screen.getByRole("heading", { name: /only 10° is available/ })
  ).toBeVisible();
});
