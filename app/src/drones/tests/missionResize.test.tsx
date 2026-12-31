import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { COMMERCIAL_AIRCRAFT } from "../model/commercialAircraft";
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
import { renderDrones, testStudy } from "./renderDrones";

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

test("motors placed by hand stay put and are reported when they crowd the airframe", () => {
  const warnings = (changes: Record<string, string>) => {
    const { starts, parts, geometry } = layoutAt(changes);
    expect(boomPairs(parts)[0][0].point[1] * 1000).toBeCloseTo(
      Number(changes["equipment.lift1.y"]),
      6
    );
    return rotorWarnings(geometry, parts, starts.preview)
      .map(({ parts: affected, problem }) => `${affected}: ${problem}`)
      .join(" ");
  };
  expect(
    warnings({ "equipment.lift1.x": "600", "equipment.lift1.y": "-300" })
  ).toMatch(/tailplane/i);
  expect(
    warnings({
      "equipment.lift1.y": "-940",
      ctrlAileronInnerPct: "70",
      ctrlAileronOuterPct: "95",
    })
  ).toContain("Left boom fitting");
});
