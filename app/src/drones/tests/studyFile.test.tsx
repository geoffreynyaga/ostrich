import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import * as downloads from "../../components/download";
import { checkAssembly, evaluateFlight } from "../model/evaluate";
import { writeChoices } from "../model/fields";
import { readStudyFile } from "../model/revisions";
import { startsOf } from "../model/starts";
import { studyFile } from "../model/studyFile";
import type { StudyRecord } from "../model/study";
import { setStudyStore } from "../storage/studyStore";
import { FLYING_WING } from "./fixtures";
import { renderDrones, testStudy } from "./renderDrones";

afterEach(() => {
  setStudyStore(null);
  vi.restoreAllMocks();
});

function fileOf(study: StudyRecord) {
  const result = checkAssembly(study.draft, evaluateFlight(study.draft));
  return studyFile(
    study,
    startsOf(study.draft),
    result.status === "ok" ? result : null
  );
}

test("the drawn aircraft is in the file, with its estimates marked", () => {
  const study = testStudy({ layout: "conventional", span: "2" });
  const { derived, study: stored } = fileOf(study);

  expect(derived!.geometry.wing!.stations.at(-1)!.y).toBe(1);
  expect(derived!.geometry.body!.length).toBeGreaterThan(0);
  const estimated = derived!.estimates.map(({ id }) => id);
  expect(estimated).toContain("rootChord");
  expect(estimated).not.toContain("span");
  const battery = derived!.parts.find(({ id }) => id === "battery")!;
  expect(battery.estimated).toEqual(["at", "sizeMm"]);
  expect(battery.sizeMm).toHaveLength(3);
  expect(stored.draft.choices).toEqual({ layout: "conventional", span: "2" });
});

test("confirming a suggested value takes it off the estimates", () => {
  const study = testStudy({ ...FLYING_WING, "equipment.battery.x": "120" });
  const suggested = {
    ...study,
    draft: { ...study.draft, provisional: ["span"] },
  };
  expect(fileOf(suggested).derived!.estimates).toContainEqual(
    expect.objectContaining({ id: "span", value: "4", unit: "m" })
  );
  const confirmed = {
    ...suggested,
    draft: writeChoices(suggested.draft, { span: "4" }),
  };
  expect(
    fileOf(confirmed).derived!.estimates.map(({ id }) => id)
  ).not.toContain("span");
});

test("importing the file reads the study and ignores the drawn values", async () => {
  const study = testStudy(FLYING_WING);
  const file = fileOf(study);
  expect(file.derived).not.toBeNull();
  expect(await readStudyFile(JSON.stringify(file))).toEqual(study);
});

test("a study with no layout has nothing drawn", () => {
  expect(fileOf(testStudy()).derived).toBeNull();
});

test.each(["mission", "equipment", "revisions", "json"])(
  "the %s step offers the file",
  async (step) => {
    renderDrones(`/${step}`, testStudy(FLYING_WING));
    expect(
      await screen.findByRole("button", { name: "Download JSON" })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View JSON" })).toHaveAttribute(
      "href",
      expect.stringMatching(/\/json$/)
    );
  }
);

test("the download holds an edit as soon as it is made", async () => {
  const user = userEvent.setup();
  const save = vi.spyOn(downloads, "downloadJson").mockImplementation(() => {});
  renderDrones("/design", testStudy(FLYING_WING));
  const span = await screen.findByRole("textbox", { name: /^Span/ });
  await user.clear(span);
  await user.type(span, "3.2");
  await user.click(screen.getByRole("button", { name: "Download JSON" }));

  const [filename, value] = save.mock.calls[0];
  const { study, derived } = value as ReturnType<typeof studyFile>;
  expect(filename).toBe("Test study.json");
  expect(study.draft.choices.span).toBe("3.2");
  expect(derived!.geometry.spanM).toBe(3.2);
});

test("the page shows the whole file and copies it", async () => {
  const user = userEvent.setup();
  const save = vi.spyOn(downloads, "downloadJson").mockImplementation(() => {});
  renderDrones("/json", testStudy(FLYING_WING));
  expect(
    await screen.findByRole("heading", { level: 1, name: "Study file" })
  ).toBeVisible();
  expect(screen.getByText('"derived":')).toBeVisible();

  await user.click(screen.getByRole("button", { name: "Copy" }));
  await waitFor(() => expect(screen.getByText("Copied")).toBeInTheDocument());
  await user.click(screen.getByRole("button", { name: "Download file" }));
  const copied = JSON.parse(await navigator.clipboard.readText());
  expect(copied).toEqual(save.mock.calls[0][1]);
  expect(await readStudyFile(JSON.stringify(copied))).toEqual(
    expect.objectContaining({ name: "Test study" })
  );
});
