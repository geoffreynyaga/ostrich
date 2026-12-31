import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { wingReynolds } from "../model/airfoil";
import { geometryOf } from "../model/designFields";
import { setStudyStore } from "../storage/studyStore";
import { FLYING_WING } from "./fixtures";
import { openSection, renderDrones, testStudy } from "./renderDrones";

afterEach(() => setStudyStore(null));

it("takes cruise flow from the highest leg, and gives none for open or unsupported entries", () => {
  const flow = (changes: Record<string, string>, provisional: string[] = []) => {
    const { draft } = testStudy({
      ...FLYING_WING,
      launchElevation: "200",
      returnAltitude: "800",
      ceiling: "12000",
      ...changes,
    });
    return wingReynolds({ ...draft, provisional }, geometryOf(draft));
  };
  const cruise = flow({})!;
  expect(cruise.altitudeM).toBe(1000);
  // ISA at 1000 m, 20 m/s and a 0.5 m chord.
  expect(cruise.macRe / ((1.1117 * 20 * 0.5) / 1.758e-5)).toBeCloseTo(1, 2);
  expect(flow({ returnAltitude: "11000" })).toBeNull();
  expect(flow({ cruiseSpeed: "" })).toBeNull();
  expect(flow({}, ["cruiseSpeed"])).toBeNull();
});

it("runs a cruise polar sweep and compares two airfoils in the drone workspace", async () => {
  const study = testStudy({ ...FLYING_WING, airfoilDesignation: "2412" });
  renderDrones("/design", study);
  await openSection("Airfoil");
  await userEvent.click(await screen.findByText("NeuralFoil section analysis"));
  await userEvent.selectOptions(
    await screen.findByLabelText("Flow conditions"),
    "macRe"
  );
  fireEvent.change(screen.getByLabelText("Ncrit"), { target: { value: "9" } });
  await userEvent.click(
    screen.getByRole("button", { name: /Sweep −6° to 22°/ })
  );
  expect(
    await screen.findByRole("slider", { name: "Inspect angle of attack" })
  ).toBeVisible();

  await userEvent.click(screen.getByRole("button", { name: "NACA 0012" }));
  expect(
    await screen.findByRole("table", {
      name: /Polar comparison between NACA 2412 and NACA 0012/,
    })
  ).toBeVisible();

  await userEvent.click(screen.getByRole("button", { name: "Drag polar" }));
  expect(
    screen.getByRole("img", { name: /Drag polar for NACA 2412.*NACA 0012/ })
  ).toBeVisible();
});
