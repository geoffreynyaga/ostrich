/*
 * These sheets were unreachable in the running app while every unit test
 * passed, because the tests wrote the shared atoms directly and so skipped the
 * question the reader actually faces: is there anything on screen that can
 * resolve this? Everything here goes through the UI.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { ReactNode } from "react";

import {
  clMaxAtom,
  committedStagesAtom,
  cruiseAltitudeFtAtom,
  cruiseSpeedKnotsAtom,
  mtowLbAtom,
  propEfficiencyCruiseAtom,
  quantityStatusesAtom,
  selectedEngineAtom,
} from "../../../domain/atoms";
import DragAnalysis from "../../drag/DragAnalysis";
import WingAndAirfoil from "../../wingAndAirfoil/WingAndAirfoil";
import Cruise from "../cruise/Cruise";
import Landing from "../landing/Landing";

vi.mock("plotly.js-basic-dist", () => ({ default: {} }));
vi.mock("react-plotly.js/factory", () => ({
  __esModule: true,
  default: () => () => null,
}));

beforeEach(() => window.localStorage.clear());

/** Some sheets fetch through TanStack Query; give them a client. */
function withProviders(store: ReturnType<typeof createStore>, ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return (
    <QueryClientProvider client={client}>
      <Provider store={store}>{ui}</Provider>
    </QueryClientProvider>
  );
}

/** What the blocked result still asks for. */
const waiting = () =>
  screen
    .getByRole("heading", { name: "This result waits for:" })
    .closest("section")?.textContent;

/** Everything an upstream stage can actually confirm today, and nothing more. */
function upstreamDoneStore() {
  const store = createStore();
  store.set(mtowLbAtom, 3697);
  store.set(cruiseAltitudeFtAtom, 10000);
  store.set(cruiseSpeedKnotsAtom, 140);
  store.set(propEfficiencyCruiseAtom, 0.78);
  store.set(clMaxAtom, 1.6);
  store.set(selectedEngineAtom, {
    number: 4,
    name: "IO-540-D",
    ratedHp: 750,
    rpm: 2700,
  });
  store.set(quantityStatusesAtom, {
    mtowLb: "confirmed",
    cruiseAltitudeFt: "confirmed",
    cruiseSpeedKnots: "confirmed",
    propEfficiencyCruise: "confirmed",
    clMax: "confirmed",
    aspectRatio: "confirmed",
    oswaldEfficiency: "confirmed",
    cd0: "confirmed",
    taperRatio: "confirmed",
    sectionMomentCoefficient: "confirmed",
    fuelFraction: "confirmed",
    propellerDiameterFt: "confirmed",
    hubDiameterRatio: "confirmed",
  });
  store.set(committedStagesAtom, {
    mtow: true,
    sref: true,
    performance: false,
    wingAndAirfoil: true,
    drag: true,
    vn: false,
    detailedWeights: false,
    wingStructural: false,
    costs: false,
  });
  return store;
}

const press = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

it("resolves every estimate no other sheet owns from the sheet that needs it", () => {
  const cruise = render(
    <Provider store={upstreamDoneStore()}>
      <Cruise />
    </Provider>
  );
  expect(waiting()).toMatch(/tail arm/i);
  press("Confirm Tail arm");
  expect(waiting()).not.toMatch(/tail arm/i);
  fireEvent.change(screen.getByLabelText(/^Thrust arm/, { selector: "input" }), {
    target: { value: "2.4" },
  });
  expect(waiting()).not.toMatch(/thrust arm/i);

  for (const label of [
    "Lift coefficient at minimum drag",
    "Wing stall angle",
    "Thrust-line offset",
    "Aerodynamic-centre station",
    "Main-gear station",
  ])
    press(`Confirm ${label}`);
  expect(waiting()).toMatch(/This sheet/);
  expect(waiting()).not.toMatch(/Takeoff weight|Wing area|Drag/);
  cruise.unmount();

  render(
    <Provider store={upstreamDoneStore()}>
      <Landing />
    </Provider>
  );
  expect(waiting()).toMatch(/approach speed ratio/i);
  press("Confirm Approach speed ratio");
  expect(waiting()).not.toMatch(/approach speed ratio/i);
});

/** The sheet cannot be confirmed until the wing has an airfoil. */
async function putOnWing(designation: string) {
  fireEvent.change(screen.getByLabelText("Search or type a designation"), {
    target: { value: designation },
  });
  fireEvent.click(
    await screen.findByRole("button", {
      name: new RegExp(`^NACA ${designation}(?!\\d)`),
    })
  );
  fireEvent.click(screen.getByRole("button", { name: "Use this airfoil" }));
}

it("confirming the wing and drag sheets clears what Cruise needs, until one is edited", async () => {
  const store = upstreamDoneStore();
  store.set(committedStagesAtom, (stages) => ({
    ...stages,
    wingAndAirfoil: false,
    drag: false,
  }));
  store.set(quantityStatusesAtom, (statuses) => ({
    ...statuses,
    taperRatio: "provisional",
    sectionMomentCoefficient: "provisional",
  }));
  const needs = /Wing and airfoil|Drag|taper ratio|pitching-moment/;

  const before = render(withProviders(store, <Cruise />));
  expect(waiting()).toMatch(/taper ratio/);
  expect(waiting()).toMatch(/pitching-moment/);
  before.unmount();

  const wing = render(withProviders(store, <WingAndAirfoil />));
  await putOnWing("2412");
  press("Confirm wing and airfoil");
  wing.unmount();
  const drag = render(withProviders(store, <DragAnalysis />));
  press("Confirm drag");
  drag.unmount();

  const cleared = render(withProviders(store, <Cruise />));
  expect(waiting()).not.toMatch(needs);
  cleared.unmount();

  const edited = render(withProviders(store, <WingAndAirfoil />));
  fireEvent.change(document.querySelector("#aero-taperRatio")!, {
    target: { value: "0.5" },
  });
  expect(store.get(committedStagesAtom).wingAndAirfoil).toBe(false);
  edited.unmount();
  const field = render(
    withProviders(store, <DragAnalysis />)
  ).container.querySelector('input[id^="drag-"]')!;
  fireEvent.change(field, { target: { value: "3" } });
  expect(store.get(committedStagesAtom).drag).toBe(false);
});
