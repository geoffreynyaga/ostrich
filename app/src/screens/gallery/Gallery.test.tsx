import { existsSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

import { readStudyFile } from "../../drones/model/revisions";
import LandingPage from "../landingPage";
import { GALLERY_DESIGNS } from "./galleryData";

afterEach(() => vi.restoreAllMocks());

test("a drone found in the gallery downloads as a study the app can open", async () => {
  const files: { name: string; file: Blob }[] = [];
  let offered: Blob;
  URL.createObjectURL = vi.fn((file: Blob) => {
    offered = file;
    return "blob:design";
  });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    files.push({ name: this.download, file: offered });
  });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/gallery"]}>
        <LandingPage />
      </MemoryRouter>
    </QueryClientProvider>
  );

  await user.type(screen.getByLabelText("Find a design"), "standard vtol survey");
  await user.click(screen.getByRole("link", { name: "Standard VTOL survey" }));
  await user.click(
    screen.getByRole("button", { name: "Download Standard VTOL survey JSON" })
  );
  expect(files.map(({ name }) => name)).toEqual(["vtol-survey.json"]);
  const study = await readStudyFile(await files[0].file.text());
  expect(study.name).toBe("Standard VTOL survey");
  expect(Object.keys(study.draft.choices).length).toBeGreaterThan(5);
});

test("every gallery design has its images and every drone opens as a study", async () => {
  expect(new Set(GALLERY_DESIGNS.map(({ type }) => type))).toEqual(
    new Set(["aircraft", "drone"])
  );
  for (const design of GALLERY_DESIGNS) {
    for (const { src } of design.views)
      expect(existsSync(`public${src}`), src).toBe(true);
    if (design.type !== "drone") continue;
    const study = await readStudyFile(JSON.stringify(design.buildJson()));
    expect(study.name).toBe(design.name);
  }
});
