import {
  agentGuide,
  APP_WRITTEN,
  DERIVED_FIELDS,
  designFile,
  SECTIONS,
  WHEN,
} from "../guide/agentGuide";
import { fuselageFile, FUSELAGES_PATH } from "../guide/fuselageFile";
import { GUIDE_PATH } from "../guide/guidePath";
import { COMMERCIAL_AIRCRAFT } from "../model/commercialAircraft";
import { DESIGNS } from "../model/designs";
import { designFields } from "../model/designFields";
import { evaluate } from "../model/evaluate";
import { writeChoices, type ChoiceField } from "../model/fields";
import { LANDING, LAUNCH } from "../model/launchFields";
import { LAYOUT, TAIL } from "../model/layoutFields";
import { LIFT_TILT, LIFT_TILT_ANGLE } from "../model/liftTilt";
import { PROFILE } from "../model/missionFields";
import { PAYLOAD_EVENT, PAYLOAD_MASS } from "../model/payloadFields";
import { fieldsOf, openSteps } from "../model/requirements";
import { readStudyFile } from "../model/revisions";
import { openStarts, startsOf } from "../model/starts";
import { createStudy, type Draft } from "../model/study";
import { studyFile } from "../model/studyFile";
import { TIME_MEASURE } from "../model/timeFields";

const PUBLIC = "../../../public";
const documented = new Set(
  SECTIONS.flatMap(({ entries }) => entries.map(({ id }) => id))
);
const values = (field: ChoiceField) => field.options.map(({ value }) => value);
const draftOf = (choices: Record<string, string>) =>
  createStudy("Test", choices).draft;

/** Enough combinations for every entry to be asked in at least one. */
const DRAFTS = values(LAUNCH).flatMap((launch) =>
  values(LAYOUT).flatMap((layout) =>
    values(PROFILE).flatMap((profile) =>
      values(TIME_MEASURE).flatMap((timeMeasure) =>
        values(PAYLOAD_EVENT).flatMap((payloadEvent) =>
          ["straight", "cranked"].map((outline) =>
            draftOf({
              launch,
              layout,
              profile,
              timeMeasure,
              payloadEvent,
              outline,
              bodyShape: outline === "cranked" ? "sections" : "ellipse",
              payloadMass: payloadEvent === "retain" ? "0" : "1",
              ...(outline === "straight" &&
                payloadEvent === "retain" && {
                  propulsionType: "reciprocating",
                }),
              ...(outline === "cranked" && {
                hardwareId: "x2820-920-11-3700",
                lift: "separate",
                sparMaterial: "none",
                ribMaterial: "none",
                landingGear: payloadEvent === "retain" ? "legs" : "studs",
              }),
            })
          )
        )
      )
    )
  )
).concat(
  values(TAIL).map((tail) =>
    draftOf({ launch: "hand", layout: "conventional", tail })
  ),
  draftOf({ launch: "hand", layout: "conventional", outline: "four" }),
  draftOf({
    launch: "hand",
    layout: "conventional",
    tail: "leaning",
    motorCount: "2",
  }),
  draftOf({ launch: "hand", layout: "conventional", wingTip: "winglets" })
);

// Run `vitest run src/drones/tests/agentGuide.test.ts -u` after a change here.
test("the published guide matches the app", async () => {
  const guide = agentGuide();
  // eslint-disable-next-line no-control-regex
  expect(guide.match(/[^\x00-\x7f]/g)).toBeNull();
  await expect(guide).toMatchFileSnapshot(`${PUBLIC}${GUIDE_PATH}`);
});

test.each(DESIGNS)("$id is published as a file that imports", async (design) => {
  const text = designFile(design);
  await expect(text).toMatchFileSnapshot(
    `${PUBLIC}/agents/designs/${design.id}.json`
  );
  const study = await readStudyFile(text);
  expect(study.name).toBe(design.name);
  for (const id of Object.keys(design.choices))
    if (!id.startsWith("equipment.") && !APP_WRITTEN.includes(id))
      expect(documented).toContain(id);
});

test("the fuselages are published in millimetres", async () => {
  const text = fuselageFile();
  await expect(text).toMatchFileSnapshot(`${PUBLIC}${FUSELAGES_PATH}`);
  const { fuselages } = JSON.parse(text);
  const believer = fuselages.find((f: { id: string }) => f.id === "mfe-believer");
  expect(believer).toMatchObject({ lengthMm: 1070, heightMm: 185 });
});

test("the guide covers every entry the app asks for, and says when", () => {
  const asked = DRAFTS.map(
    (draft) => new Set(fieldsOf(draft).map(({ id }) => id))
  );
  const all = new Set(asked.flatMap((set) => [...set]));
  expect([...all].filter((id) => !documented.has(id))).toEqual([]);
  const always = [...all].filter((id) => asked.every((set) => set.has(id)));
  const sometimes = [...all].filter((id) => !always.includes(id));
  expect(Object.keys(WHEN).sort()).toEqual(sometimes.sort());
  expect(all).toContain(LANDING.id);
});

describe("lift motor lean", () => {
  const LEAN = [LIFT_TILT, LIFT_TILT_ANGLE];
  const vtol = (lift: string) =>
    draftOf({ launch: "vtol", layout: "conventional", lift });
  const asked = (draft: Draft) =>
    fieldsOf(draft).filter((field) => LEAN.some(({ id }) => id === field.id));

  test.each(["separate", "tilt"])("is asked for with %s lift", (lift) => {
    expect(asked(vtol(lift))).toEqual(LEAN);
  });

  test("is not asked for on a tail-sitter", () => {
    expect(asked(vtol("tail-sitter"))).toEqual([]);
  });

  test.each(["separate", "tilt"])(
    "is dropped when an aircraft with %s lift changes to a hand launch",
    (lift) => {
      const hand = writeChoices(vtol(lift), { launch: "hand" });
      expect(hand.choices.lift).toBe(lift);
      expect(asked(hand)).toEqual([]);
    }
  );

  test("has the launch and the lift as prerequisites in the guide", () => {
    const when = "launch is vtol and lift is separate or tilt";
    expect(LEAN.map(({ id }) => WHEN[id])).toEqual([when, when]);
    const guide = agentGuide();
    expect(guide).toContain(`// Lift motor lean. Needed when ${when}. `);
    expect(guide).toMatch(
      new RegExp(`// Lean angle, degrees .*\\. Needed when ${when}\\. `)
    );
  });
});

test("the guide covers every top-level key in an exported derived payload", () => {
  const vtol = createStudy(DESIGNS[0].name, DESIGNS[0].choices);
  const vtolResult = evaluate(vtol.draft);
  const vtolDerived = studyFile(
    vtol,
    startsOf(vtol.draft),
    vtolResult.status === "ok" ? vtolResult : null
  ).derived!;

  const canard = createStudy("Canard", {
    launch: "hand",
    layout: "canard",
    span: "2",
  });
  const canardDerived = studyFile(canard, startsOf(canard.draft), null)
    .derived!;

  const tandem = createStudy("Tandem", {
    launch: "hand",
    layout: "tandem",
    span: "2",
  });
  const tandemDerived = studyFile(tandem, startsOf(tandem.draft), null)
    .derived!;

  const exportedKeys = new Set([
    ...Object.keys(vtolDerived),
    ...Object.keys(canardDerived),
    ...Object.keys(tandemDerived),
  ]);
  const documentedKeys = DERIVED_FIELDS.map(([key]) => key);
  expect(documentedKeys.sort()).toEqual([...exportedKeys].sort());
});

test("the complete designs calculate and the others draw", () => {
  for (const { id, choices } of DESIGNS) {
    const draft = draftOf(choices);
    const starts = startsOf(draft);
    if (choices.span) {
      expect([id, evaluate(draft).status]).toEqual([id, "ok"]);
      expect([id, [...openSteps(draft)]]).toEqual([id, []]);
    } else {
      const open = openStarts(draft, starts).map(({ field }) => field.id);
      expect([id, open]).toEqual([
        id,
        expect.arrayContaining(
          designFields(draft)
            .filter((field) => !("fallback" in field))
            .map((field) => field.id)
        ),
      ]);
    }
  }
});

test("a suggested payload suits the takeoff mass of the aircraft", () => {
  for (const { id, takeoffKg } of COMMERCIAL_AIRCRAFT) {
    const { choices } = DESIGNS.find((design) => design.id === id)!;
    const payload = startsOf(draftOf(choices)).byId.get(PAYLOAD_MASS.id);
    expect([id, Number(payload?.value) < takeoffKg / 3]).toEqual([id, true]);
  }
});
