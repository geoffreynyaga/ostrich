import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";

import { AILERON_CHORD_PCT, CONTROLS_FIELDS } from "../model/controlFields";
import { DRAG_FIELDS } from "../model/dragBuildup";
import { ENV_GUST_VC, ENVELOPE_FIELDS } from "../model/envelope";
import {
  middleOf,
  numberOrUsual,
  rangeOf,
  readText,
  toText,
  usualOf,
} from "../model/fields";
import { FLYING_WING } from "./fixtures";
import { openSection, renderDrones, testStudy } from "./renderDrones";

const { draft } = testStudy(FLYING_WING);
const ranged = [...CONTROLS_FIELDS, ...DRAG_FIELDS, ...ENVELOPE_FIELDS].filter(
  (field) => field.range
);

test.each(ranged.map((field) => [field.id, field] as const))(
  "%s has a source and starts at a value its own check accepts",
  (_, field) => {
    const range = rangeOf(field, draft)!;
    const { value, basis } = usualOf(field, draft)!;
    expect(field.cite).toBeTruthy();
    expect(basis).toContain(field.cite!);
    expect(value).toBeGreaterThanOrEqual(range[0]);
    expect(value).toBeLessThanOrEqual(range[1]);
    expect(readText(toText(value, 6), field.schema).status).toBe("ok");
    if (!field.start) expect(value).toBe(middleOf(range));
  }
);

test("an entered number replaces the middle of the range", () => {
  expect(numberOrUsual(draft, AILERON_CHORD_PCT)).toBe(25);
  const entered = testStudy({ ctrlAileronChordPct: "28" }).draft;
  expect(numberOrUsual(entered, AILERON_CHORD_PCT)).toBe(28);
  expect(usualOf(ENV_GUST_VC, draft)?.value).toBe(15.24);
});

test("a slider covers the recommended range and the box takes any number", async () => {
  const user = userEvent.setup();
  renderDrones("/drag", testStudy(FLYING_WING));
  const box = await screen.findByRole("textbox", { name: /^Body laminar/ });
  const slider = screen.getByRole("slider", { name: /^Body laminar/ });
  expect(box).toHaveValue("10");
  expect(slider).toHaveAttribute("min", "5");
  expect(slider).toHaveAttribute("max", "15");

  fireEvent.change(slider, { target: { value: "12" } });
  expect(box).toHaveValue("12");
  expect(screen.queryByText(/^Outside the usual/)).toBeNull();

  await user.clear(box);
  await user.type(box, "20");
  expect(screen.getByText("Outside the usual 5 to 15")).toBeVisible();
});

test("an entry without a recommended range has no slider", async () => {
  renderDrones("/design", testStudy(FLYING_WING));
  await openSection("Wing");
  expect(await screen.findByLabelText("Span m")).toHaveValue(FLYING_WING.span);
  expect(screen.queryByRole("slider")).toBeNull();
});

test("the section menu marks the parts with entries to settle", async () => {
  const { span: _, ...rest } = FLYING_WING;
  renderDrones("/design", testStudy(rest));
  const menu = await screen.findByRole("group", { name: "Sections" });
  expect(
    within(menu).getByRole("button", { name: "Wing, has entries to settle" })
  ).toBeVisible();
  expect(within(menu).getByRole("button", { name: "Wing tips" })).toBeVisible();
});
