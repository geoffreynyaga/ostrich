import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { balanceCheck } from "../model/balanceCheck";
import { drawnLoads, reportedLoads } from "../model/balanceLoads";
import { geometryOf } from "../model/designFields";
import survey from "../model/designs/vtol-survey.json";
import type { Part } from "../model/equipment";
import { evaluate } from "../model/evaluate";
import { toText } from "../model/fields";
import type { Point } from "../model/mesh";
import { startsOf } from "../model/starts";
import type { Draft } from "../model/study";
import { solveLattice } from "../model/vortexLattice";
import { setStudyStore } from "../storage/studyStore";
import { openSection, renderDrones, testStudy } from "./renderDrones";

vi.mock("../ui/AircraftScene", () => ({
  default: ({ parts, cg }: { parts: Part[]; cg: Point | null }) => (
    <div data-testid="scene" data-parts={parts.length} data-cg={String(!!cg)} />
  ),
}));

afterEach(() => setStudyStore(null));

const DELIVERY = { payloadEvent: "deliver", deliveredMass: "1" };
/** A camera replaces the cargo, which the layout was not confirmed for. */
const STALE = { payloadShape: "camera" };

const studyOf = (changes: Record<string, string> = {}) =>
  testStudy({ ...survey, ...changes });

function reportedOf(draft: Draft) {
  const result = evaluate(draft);
  return { result, ...reportedLoads(draft, geometryOf(draft), result) };
}

const massOf = (parts: Part[]) => parts.reduce((sum, { kg }) => sum + kg!, 0);

test("a payload drop takes its mass and moment off the landing balance", () => {
  const { loads, cgs } = reportedOf(studyOf(DELIVERY).draft);
  const [launch, landing] = loads.map(massOf);
  expect(launch - landing).toBeCloseTo(1, 9);

  const payload = loads[0].find(({ group }) => group === "Payload")!;
  expect(cgs[1]![0]).toBeCloseTo(
    (cgs[0]![0] * launch - payload.point[0]) / landing,
    9
  );
  expect(cgs[1]![0]).toBeGreaterThan(cgs[0]![0]);
});

test("a payload that is kept leaves one balance point", () => {
  const { cgs } = reportedOf(studyOf().draft);
  expect(cgs[1]).toEqual(cgs[0]);
});

test("reported loads leave out an estimated boom size that is drawn", () => {
  const { draft } = studyOf();
  const open = { ...draft, provisional: ["boomOuter"] };
  const result = evaluate(open);
  expect(result.status).toBe("ok");
  const sizes = (loads: Part[][]) =>
    loads.map((parts) => parts.find(({ id }) => id === "lift0")!.boomMm);

  expect(sizes(drawnLoads(open, result, startsOf(open)))).toEqual([
    expect.any(Number),
    expect.any(Number),
  ]);
  expect(sizes(balanceCheck(open, result)!.loads)).toEqual([
    undefined,
    undefined,
  ]);
});

test.each([
  ["a stale layout", studyOf(STALE).draft],
  ["a flight that is not worked out", studyOf({ cruiseSpeed: "" }).draft],
  [
    "a position that is still an estimate",
    { ...studyOf().draft, provisional: ["equipment.battery.x"] },
  ],
])("%s has no balance point and still has parts to draw", (_, draft) => {
  const { result, cgs } = reportedOf(draft);
  expect(cgs).toEqual([null, null]);
  expect(balanceCheck(draft, result)?.rotors ?? null).toBeNull();
  for (const parts of drawnLoads(draft, result, startsOf(draft)))
    expect(parts.map(({ kind }) => kind)).toEqual(
      expect.arrayContaining(["battery", "motor", "lift"])
    );
});

test("Equipment and Design report the same launch and landing balance", async () => {
  const study = studyOf(DELIVERY);
  const { draft } = study;
  const { cgs } = reportedOf(draft);
  const geometry = geometryOf(draft);
  const { neutralX } = solveLattice(geometry)!;
  expect(balanceCheck(draft, evaluate(draft))!.cgs).toEqual(cgs);

  const { unmount } = renderDrones("/equipment", study);
  await openSection("Balance");
  for (const [i, load] of ["launch", "landing"].entries())
    expect(
      screen.getByText(`Balance at ${load}`).parentElement
    ).toHaveTextContent(`${toText(cgs[i]![0] * 1000, 1)} mm aft`);
  unmount();

  renderDrones("/design", study);
  await openSection("Lift");
  const margin = (neutralX - cgs[0]![0]) / geometry.mac!.chord;
  await waitFor(() =>
    expect(
      screen.getByText("Static margin").closest("div")
    ).toHaveTextContent(`${toText(margin * 100, 1)}%`)
  );
});

test("a stale layout hides every balance and keeps the drawing", async () => {
  const user = userEvent.setup();
  const { unmount } = renderDrones("/equipment", studyOf());
  await openSection("Payload");
  expect(await screen.findByTestId("scene")).toHaveAttribute("data-cg", "true");
  const drawn = screen.getByTestId("scene").getAttribute("data-parts");

  await user.selectOptions(screen.getByLabelText("Drawn as"), "camera");
  await waitFor(() =>
    expect(screen.getByTestId("scene")).toHaveAttribute("data-cg", "false")
  );
  expect(screen.getByTestId("scene")).toHaveAttribute("data-parts", drawn);
  expect(screen.queryByText("Centre of gravity")).not.toBeInTheDocument();
  await openSection("Balance");
  expect(screen.queryByText(/mm aft$/)).not.toBeInTheDocument();
  expect(screen.queryByText(/^CG at/)).not.toBeInTheDocument();
  unmount();

  renderDrones("/design", studyOf(STALE));
  await openSection("Lift");
  expect(
    (await screen.findByText("Static margin")).closest("div")
  ).toHaveTextContent("Not known");
});
