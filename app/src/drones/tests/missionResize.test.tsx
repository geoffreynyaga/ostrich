import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { COMMERCIAL_AIRCRAFT } from "../model/commercialAircraft";
import { controlSurfaces } from "../model/controlSurfaces";
import { readRibs } from "../model/ribs";
import { boomPairs } from "../model/boom";
import { geometryOf } from "../model/designFields";
import { equipment } from "../model/equipment";
import { selectedLift, thrustToWeight } from "../model/liftSystem";
import { clearancesExport, rotorWarnings } from "../model/rotorClearance";
import { roughMasses } from "../model/starts";
import { DESIGNS } from "../model/designs";
import { resizeToMission } from "../model/resize";
import { confirmStarts, openStarts, startsOf } from "../model/starts";
import { setStudyStore } from "../storage/studyStore";
import { openSection, renderDrones, testStudy } from "./renderDrones";

afterEach(() => setStudyStore(null));

const mugin = testStudy({
  ...DESIGNS.find(({ id }) => id === "mugin-ev350")!.choices,
  role: "survey",
  profile: "return",
  payloadMass: "1",
  outboundKm: "10",
}).draft;
const confirmed = confirmStarts(
  mugin,
  openStarts(mugin, startsOf(mugin), "design")
);
const mission = resizeToMission(confirmed, startsOf(confirmed));

test("the reference releases confirmed dimensions but retains the Mugin pod and mission", () => {
  expect(confirmed.choices.span).toBe("3.5");
  expect(mission.choices).toMatchObject({
    bodyShape: "sections",
    payloadMass: "1",
    outboundKm: "10",
    bodySections: startsOf(mugin).preview.choices.bodySections,
  });
  expect(mission.provisional).toContain("bodySections");
  expect(mission.choices.span).toBeUndefined();
  expect(mission.choices.tailplaneSpan).toBeUndefined();
  const c = startsOf(mission).preview.choices;
  const lengths = COMMERCIAL_AIRCRAFT.filter(
    (a) =>
      a.layout === "conventional" &&
      a.launch === "vtol" &&
      !a.engine &&
      a.lengthM
  )
    .map((a) => a.lengthM! / a.spanM)
    .sort((a, b) => a - b);
  const mid = (lengths.length - 1) / 2;
  expect(Number(c.bodyLength) / Number(c.span)).toBeCloseTo(
    (lengths[Math.floor(mid)] + lengths[Math.ceil(mid)]) / 2,
    2
  );
});

test.each<Record<string, string>>([
  { outboundKm: "40" },
  { payloadMass: "6" },
  { timeMeasure: "endurance", requiredTime: "50", timeUnit: "min" },
])("a larger requirement resizes the complete airframe %o", (change) => {
  const initial = startsOf(mission);
  const next = startsOf({
    ...mission,
    choices: { ...mission.choices, ...change },
  });
  expect(initial.missionStatus).toBe("ok");
  expect(next.missionStatus).toBe("ok");
  for (const key of [
    "span",
    "rootChord",
    "bodyLength",
    "tailplaneSpan",
    "finSpan",
  ])
    expect(Number(next.preview.choices[key])).toBeGreaterThan(
      Number(initial.preview.choices[key])
    );
});

test("a full resize respects locks and custom cross-sections", () => {
  const choices = {
    ...confirmed.choices,
    bodySections: "custom",
    "equipment.battery.x": "100",
  };
  const draft = {
    ...confirmed,
    choices,
    locked: ["span", "equipment.battery.x"],
  };
  expect(resizeToMission(draft).choices).toMatchObject({
    span: "3.5",
    bodySections: "custom",
    "equipment.battery.x": "100",
  });

  expect(
    resizeToMission({ ...draft, locked: ["referenceAirframe"] }).choices
  ).toEqual(choices);
});

test("confirmed geometry returns to estimates in one undoable action", async () => {
  const user = userEvent.setup();
  const study = testStudy({
    ...mission.choices,
    span: "3",
    tailplaneSpan: "1",
  });
  const { rows } = renderDrones("/design", study);
  await user.click(
    await screen.findByRole("button", { name: "Resize to mission" })
  );
  await waitFor(() =>
    expect(rows.get(study.id)!.draft.choices.span).toBeUndefined()
  );
  await user.click(screen.getByRole("button", { name: "Undo" }));
  await waitFor(() =>
    expect(rows.get(study.id)!.draft.choices).toEqual(study.draft.choices)
  );
});

test("the retained pod can be confirmed without editing a section", async () => {
  const study = { ...testStudy({}), draft: mission };
  const { rows } = renderDrones("/fuselage", study);
  await openSection("Cross-sections");
  await userEvent.click(
    await screen.findByRole("button", { name: "Confirm cross-sections" })
  );
  await waitFor(() =>
    expect(rows.get(study.id)!.draft.provisional).not.toContain("bodySections")
  );
  expect(rows.get(study.id)!.draft.choices.bodySections).toBe(
    mission.choices.bodySections
  );
});

test("an incomplete mission links to missing fields and offers no solved span", async () => {
  const study = testStudy({ layout: "conventional", span: "3" });
  renderDrones("/design", study);
  expect(
    await screen.findByRole("button", { name: "Resize to mission" })
  ).toBeDisabled();
  expect(screen.getByRole("link", { name: "Mission" })).toHaveAttribute(
    "href",
    `/drones/${study.id}/mission`
  );
  expect(screen.queryByText(/Estimated span after resizing/)).toBeNull();
});

function layoutAt(changes: Record<string, string>) {
  const draft = {
    ...mission,
    choices: {
      ...mission.choices,
      // A heavy enough pack that short and long missions need different motors.
      specificEnergy: "130",
      outboundKm: "40",
      ...changes,
    },
  };
  const starts = startsOf(draft);
  const geometry = geometryOf(starts.preview);
  const parts = equipment(
    draft,
    geometry,
    null,
    false,
    starts.preview,
    roughMasses(starts)
  );
  const [front, rear] = boomPairs(parts)[0];
  return {
    draft,
    starts,
    parts,
    geometry,
    length: rear.point[0] - front.point[0],
    gaps: clearancesExport(geometry, parts)!.liftPropeller!,
  };
}

test("the 1.93 m Mugin wing fits balanced booms shorter than the body with room at the tail", () => {
  const { geometry, parts, length, gaps, starts } = layoutAt({
    span: "1.93",
    bodyLength: "1.04",
    rootChord: "0.297",
    tipChord: "0.134",
    tailplaneSpan: "0.593",
    tailplanePosition: "0.572",
  });
  expect(length).toBeLessThan(geometry.body!.length);
  expect(gaps.tail).toBeGreaterThan((533.4 / 2) * 0.1);
  expect(rotorWarnings(geometry, parts, starts.preview)).toEqual([]);
});

test("changing mission or airframe resizes the booms without committing trial motors", () => {
  const short = layoutAt({ outboundKm: "10" });
  const long = layoutAt({});
  expect(long.length).toBeGreaterThan(short.length);
  // A longer fuselage moves the tail. It need not lengthen a wing-limited boom.
  const longerBody = layoutAt({ bodyLength: "1.6" });
  expect(longerBody.gaps.tail).toBeGreaterThan(long.gaps.tail!);
  expect(longerBody.gaps.wing).toBeGreaterThan(0);
  expect(layoutAt({ span: "2.2" }).length).not.toBeCloseTo(long.length, 3);
  for (const { draft, starts, parts, geometry } of [
    short,
    long,
    layoutAt({ outboundKm: "10", payloadMass: "6" }),
  ]) {
    expect(starts.missionStatus).toBe("ok");
    expect(selectedLift(draft)).toBeNull();
    const lift = selectedLift(starts.preview)!;
    expect(thrustToWeight(lift, starts.loadedKg!)).toBeGreaterThanOrEqual(2);
    expect(rotorWarnings(geometry, parts, starts.preview)).toEqual([]);
  }
  expect(selectedLift(short.starts.preview)?.id).not.toEqual(
    selectedLift(long.starts.preview)?.id
  );
});

test("a manually positioned rear rotor with insufficient tail clearance is flagged on Design", async () => {
  const { draft } = layoutAt({
    "equipment.lift1.x": "600",
    "equipment.lift1.y": "-300",
  });
  renderDrones("/design", { ...testStudy({}), draft });
  expect(
    await screen.findByText(/the tailplane.*, needs .* mm clear/)
  ).toBeInTheDocument();
});

test.each([
  {},
  { outboundKm: "10" },
  { ctrlAileronInnerPct: "60" },
  { payloadMass: "6", outboundKm: "10" },
] as Record<string, string>[])(
  "the boom joint and its outer rib stay inboard of the moving surface %o",
  (changes) => {
    const { starts, parts, geometry } = layoutAt(changes);
    const [aileron] = controlSurfaces(starts.preview, geometry, parts);
    const ribs = readRibs(starts.preview);
    const rib = ribs.status === "ok" ? ribs.ribs.thicknessMm : 0;
    if (changes.ctrlAileronInnerPct)
      expect(aileron.ends[0]).toBeCloseTo(geometry.spanM! * 0.3, 6);
    expect(boomPairs(parts)).toHaveLength(2);
    for (const [front] of boomPairs(parts)) {
      const edge = Math.abs(front.point[1]) * 1000 + front.jointMm! / 2 + rib;
      expect(aileron.ends[0] * 1000 - edge).toBeGreaterThanOrEqual(
        changes.ctrlAileronInnerPct ? rib : 50 - 1e-8
      );
    }
  }
);
test("the left and right rotor with one problem share a message", () => {
  const { starts, parts, geometry } = layoutAt({
    "equipment.lift1.x": "600",
    "equipment.lift1.y": "-300",
    "equipment.lift3.x": "600",
    "equipment.lift3.y": "300",
  });
  const tail = rotorWarnings(geometry, parts, starts.preview).filter(
    ({ problem }) => problem.includes("the tailplane")
  );
  expect(tail.map((found) => found.parts)).toEqual(["Rear lift motors"]);
});

test("the aileron estimates are the ends that are drawn", () => {
  const { starts, parts, geometry } = layoutAt({});
  const [aileron] = controlSurfaces(starts.preview, geometry, parts);
  const half = geometry.spanM! / 2;
  const estimates = ["ctrlAileronInnerPct", "ctrlAileronOuterPct"].map((id) =>
    Number(starts.byId.get(id)?.value)
  );
  aileron.ends.forEach((end, i) =>
    expect(estimates[i]).toBeCloseTo((100 * end) / half, 1)
  );
});

test("a manually placed joint inside the aileron is reported without moving it", () => {
  const { starts, parts, geometry } = layoutAt({
    "equipment.lift1.y": "-940",
    ctrlAileronInnerPct: "70",
    ctrlAileronOuterPct: "95",
  });
  expect(boomPairs(parts)[0][0].point[1]).toBe(-0.94);
  expect(
    rotorWarnings(geometry, parts, starts.preview).map((found) => found.parts)
  ).toContain("Left boom fitting");
});
