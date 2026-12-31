import { fireEvent, render, screen, within } from "@testing-library/react";
import { Provider, createStore } from "jotai";

import { layoutInputsAtom } from "../../domain/layoutInputs";
import DragAnalysis from "./DragAnalysis";

const renderSheet = (store = createStore()) => {
  render(
    <Provider store={store}>
      <DragAnalysis />
    </Provider>
  );
  return store;
};

describe("DragAnalysis shared layout inputs", () => {
  it("does not publish legacy workbook tyre seeds on mount", () => {
    const store = renderSheet();
    expect(store.get(layoutInputsAtom)).toEqual({});
  });

  it("publishes explicit tyre entries and feeds them into the drag build-up", () => {
    const store = renderSheet();

    const widthInput = document.querySelector(
      "#drag-tyreWidthIn"
    ) as HTMLInputElement;
    const diameterInput = document.querySelector(
      "#drag-tyreDiameterIn"
    ) as HTMLInputElement;

    fireEvent.change(widthInput, { target: { value: "12" } });
    fireEvent.change(diameterInput, { target: { value: "24" } });

    expect(store.get(layoutInputsAtom)).toEqual({
      tyreWidthIn: 12,
      tyreDiameterIn: 24,
    });
    const gearDrag = () => {
      const label = screen.getByText("Landing gear", { selector: "dt" });
      return parseFloat(within(label.parentElement!).getByRole("definition").textContent!);
    };
    const initial = gearDrag();
    fireEvent.change(widthInput, { target: { value: "14" } });
    expect(gearDrag()).toBeGreaterThan(initial);
    fireEvent.change(diameterInput, { target: { value: "20" } });
    expect(gearDrag()).toBeLessThan(initial);
  });

  it("counts the tyre estimates on the closed section", () => {
    renderSheet();
    const gear = screen.getByText("Landing gear", { selector: "summary" });
    expect(gear).toHaveTextContent("2 to confirm");

    fireEvent.click(gear);
    fireEvent.click(screen.getByRole("button", { name: "Confirm Tyre width" }));
    fireEvent.click(gear);
    expect(gear).toHaveTextContent("1 to confirm");
  });

  it("supports explicit confirmation and invalidates on clear or invalid value", () => {
    const store = renderSheet();

    fireEvent.click(screen.getByText("Landing gear", { selector: "summary" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Confirm Tyre width" })
    );
    const widthInput = document.querySelector(
      "#drag-tyreWidthIn"
    ) as HTMLInputElement;
    expect(store.get(layoutInputsAtom)).toEqual({
      tyreWidthIn: Number(widthInput.value),
    });

    fireEvent.change(widthInput, { target: { value: "" } });
    fireEvent.blur(widthInput);
    expect(store.get(layoutInputsAtom)).toEqual({});
    expect(widthInput.value).toBe("");
    expect(screen.getByText("Enter a number.")).toBeVisible();

    fireEvent.change(widthInput, { target: { value: "-4" } });
    expect(store.get(layoutInputsAtom)).toEqual({});
    expect(screen.getByText("Must be greater than zero.")).toBeVisible();
  });

  it("reads pre-confirmed tyre values and resets only drag layout keys", () => {
    const store = createStore();
    store.set(layoutInputsAtom, {
      wFuselageFt: 4.2,
      tyreWidthIn: 6,
      tyreDiameterIn: 15,
    });

    renderSheet(store);

    expect(
      (document.querySelector("#drag-tyreWidthIn") as HTMLInputElement).value
    ).toBe("6");
    expect(
      (document.querySelector("#drag-tyreDiameterIn") as HTMLInputElement).value
    ).toBe("15");

    fireEvent.click(screen.getByRole("button", { name: "Reset drag entries" }));
    expect(store.get(layoutInputsAtom)).toEqual({ wFuselageFt: 4.2 });
  });
});
