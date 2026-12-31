import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { geometryOf } from "../model/designFields";
import { perimeterOf, TAIL_AIRFOIL } from "../model/section";
import { setStudyStore } from "../storage/studyStore";
import { openSection, renderDrones, testStudy } from "./renderDrones";

afterEach(() => setStudyStore(null));

const RECTANGLE = {
  layout: "flying-wing",
  outline: "straight",
  span: "2",
  rootChord: "0.25",
  tipChord: "0.25",
  sweep: "0",
  dihedral: "0",
  thickness: "12",
};
const geometry = (choices: Record<string, string>) =>
  geometryOf(testStudy(choices).draft);

test("the wetted area counts the wing and the tail outside the body", () => {
  // Raymer, 6th ed., Eq. 7.12 gives the wetted area of a usual section.
  expect(
    geometry(RECTANGLE).wettedM2! / (0.5 * (1.977 + 0.52 * 0.12))
  ).toBeCloseTo(1, 2);
  const plane = {
    ...RECTANGLE,
    layout: "conventional",
    bodyLength: "1.25",
    bodyWidth: "0.2",
    bodyHeight: "0.2",
    bodyNose: "0.5",
    tailplaneSpan: "0.6",
    tailplaneRoot: "0.1",
    tailplaneTip: "0.1",
    tailplaneSweep: "0",
    tailplanePosition: "2",
    finSpan: "0.2",
    finRoot: "0.1",
    finTip: "0.1",
    finSweep: "0",
    finPosition: "2",
  };
  // The body is centred on the wing root, so it covers its full width there.
  const wing = 0.25 * (2 - 0.2) * perimeterOf("clark-y", 0.12);
  const tail = (0.6 * 0.1 + 0.2 * 0.1) * perimeterOf(TAIL_AIRFOIL, 0.12);
  const body = (3.4 * (Math.PI / 4) * 1.25 * 0.4) / 2;
  expect(geometry(plane).wettedM2).toBeCloseTo(wing + tail + body, 10);
  expect(geometry({ ...plane, finTip: "" }).wettedM2).toBeNull();
});

test("moving the tail in the plan carries the fin, and undo and locks hold", async () => {
  const user = userEvent.setup();
  const study = testStudy({
    ...RECTANGLE,
    layout: "conventional",
    tailplanePosition: "0.15",
    finPosition: "0.2",
  });
  renderDrones("/design", study);
  await user.click(await screen.findByRole("button", { name: "Top" }));
  const positions = async () => {
    await openSection("Tailplane");
    const tail = (screen.getByLabelText("Tailplane position m") as HTMLInputElement).value;
    await openSection("Fin");
    const fin = (screen.getByLabelText("Fin position m") as HTMLInputElement).value;
    return [tail, fin];
  };
  await user.click(
    screen.getByRole("button", { name: "Tailplane position dimension" })
  );
  expect(screen.getByLabelText("Edit Tailplane position")).toHaveValue("0.15");
  await user.selectOptions(screen.getByLabelText("Measure from"), "gap");
  // The wing root is 0.25 m, so the tail starts 0.1 m ahead of its rear edge.
  const gap = screen.getByLabelText("Clear gap");
  expect(gap).toHaveValue("-0.1");
  await user.clear(gap);
  await user.type(gap, "0.5{Enter}");
  expect(await positions()).toEqual(["0.75", "0.8"]);

  await openSection("Wing");
  const span = screen.getByLabelText("Span m");
  await user.clear(span);
  await user.type(span, "3");
  expect(screen.getByText("0.75 m²")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(await positions()).toEqual(["0.75", "0.8"]);
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(await positions()).toEqual(["0.15", "0.2"]);

  await openSection("Fin");
  await user.click(screen.getByRole("button", { name: "Lock fin position" }));
  expect(
    screen.getByRole("button", { name: "Tailplane position dimension" })
  ).toHaveAttribute("aria-disabled", "true");
});
