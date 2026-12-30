import { existsSync, readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { vi } from "vitest";

import { readStudyFile } from "../../drones/model/revisions";
import * as downloadModule from "../../drones/ui/download";
import Gallery from "./Gallery";
import GalleryDesignDetail from "./GalleryDesignDetail";
import { GALLERY_DESIGNS, formatPaxLabel } from "./galleryData";

function renderGallery(initialEntry = "/gallery") {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/gallery" element={<Gallery />} />
          <Route path="/gallery/:id" element={<GalleryDesignDetail />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

test("every gallery render exists on disk and every drone JSON is a valid importable study", async () => {
  expect(GALLERY_DESIGNS.some((item) => item.type === "aircraft")).toBe(true);
  expect(GALLERY_DESIGNS.some((item) => item.type === "drone")).toBe(true);

  for (const design of GALLERY_DESIGNS) {
    for (const view of design.views) {
      expect(existsSync(`public${view.src}`)).toBe(true);
    }

    const payload = design.buildJson();
    if (design.type === "drone") {
      const parsed = await readStudyFile(JSON.stringify(payload));
      expect(parsed.name).toBe(design.name);
      expect(Object.keys(parsed.draft.choices).length).toBeGreaterThan(5);
    } else {
      expect(payload).toMatchObject({
        format: "ostrich-aircraft-design",
        schema: 1,
        design: {
          id: design.id,
          name: design.name,
          type: "aircraft",
          form: design.form,
          pax: design.pax,
        },
      });
    }
  }
});

test("shows project name, type, form, pax, view toggle, and downloads JSON", async () => {
  const downloadSpy = vi
    .spyOn(downloadModule, "downloadJson")
    .mockImplementation(() => {});
  const user = userEvent.setup();
  renderGallery();

  expect(
    screen.getByRole("heading", { name: "Design gallery" })
  ).toBeVisible();
  expect(
    screen.getByText(`Showing ${GALLERY_DESIGNS.length} designs`)
  ).toBeVisible();

  const singleHeading = screen.getByRole("heading", {
    name: "Single piston prop",
  });
  const singleCard = singleHeading.closest("article");
  expect(singleCard).not.toBeNull();
  const inSingle = within(singleCard!);

  expect(inSingle.getByText("Single piston")).toBeVisible();
  expect(inSingle.getByText("3 pax")).toBeVisible();
  expect(inSingle.getByRole("img")).toHaveAttribute(
    "src",
    "/gallery/aircraft-single.webp"
  );

  await user.click(inSingle.getByRole("button", { name: "See-through" }));
  expect(inSingle.getByRole("img")).toHaveAttribute(
    "src",
    "/gallery/aircraft-single-xray.webp"
  );

  await user.click(
    inSingle.getByRole("button", { name: "Download Single piston prop JSON" })
  );
  expect(downloadSpy).toHaveBeenCalledWith(
    "single-piston-prop.json",
    expect.objectContaining({ format: "ostrich-aircraft-design" })
  );

  const vtolCard = screen
    .getByRole("heading", { name: "Standard VTOL survey" })
    .closest("article");
  expect(vtolCard).not.toBeNull();
  const inVtol = within(vtolCard!);
  expect(inVtol.getByText("VTOL")).toBeVisible();
  expect(inVtol.getByText("Uncrewed")).toBeVisible();

  await user.click(
    inVtol.getByRole("button", { name: "Download Standard VTOL survey JSON" })
  );
  expect(downloadSpy).toHaveBeenCalledWith(
    "vtol-survey.json",
    expect.objectContaining({ format: "ostrich-drone-study" })
  );
});

test("filters designs by type, form, and search query", async () => {
  const user = userEvent.setup();
  renderGallery();

  await user.click(screen.getByRole("button", { name: "Drones" }));
  const droneCount = GALLERY_DESIGNS.filter((d) => d.type === "drone").length;
  expect(screen.getByText(`Showing ${droneCount} designs`)).toBeVisible();
  expect(
    screen.queryByRole("heading", { name: "Single piston prop" })
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "Cargo VTOL" })
  ).toBeVisible();

  await user.click(screen.getByRole("button", { name: "Blended wing" }));
  expect(screen.getByText("Showing 1 design")).toBeVisible();
  expect(
    screen.getByRole("heading", { name: "Blended wing" })
  ).toBeVisible();

  await user.click(screen.getByRole("button", { name: "All" }));
  await user.type(screen.getByLabelText("Find a design"), "sailplane");
  expect(screen.getByText("Showing 1 design")).toBeVisible();
  expect(
    screen.getByRole("heading", { name: "Unpowered sailplane" })
  ).toBeVisible();

  await user.type(screen.getByLabelText("Find a design"), "zzzz");
  expect(screen.getByText(/No design matches/)).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Show all designs" }));
  expect(
    screen.getByText(`Showing ${GALLERY_DESIGNS.length} designs`)
  ).toBeVisible();
});

test("formats pax labels clearly for crewed aircraft and drones", () => {
  expect(formatPaxLabel({ type: "aircraft", pax: 3, crew: 1 })).toBe("3 pax");
  expect(formatPaxLabel({ type: "aircraft", pax: 0, crew: 1 })).toBe(
    "0 pax, 1 crew"
  );
  expect(formatPaxLabel({ type: "drone", pax: null, crew: null })).toBe(
    "Uncrewed"
  );
});

test("links every gallery card to its dedicated detail page and lists all designs in sitemap.xml", () => {
  renderGallery();
  const sitemap = readFileSync("public/sitemap.xml", "utf8");

  for (const design of GALLERY_DESIGNS) {
    const titleLink = screen.getByRole("link", { name: design.name });
    expect(titleLink).toHaveAttribute("href", `/gallery/${design.id}`);

    const imageLink = screen.getByRole("link", {
      name: `View ${design.name} details`,
    });
    expect(imageLink).toHaveAttribute("href", `/gallery/${design.id}`);

    const card = titleLink.closest("article");
    expect(card).not.toBeNull();
    expect(
      within(card!).getByRole("link", { name: "View details" })
    ).toHaveAttribute("href", `/gallery/${design.id}`);

    expect(sitemap).toContain(
      `<loc>https://ostrich.geoffreynyaga.com/gallery/${design.id}</loc>`
    );
  }
});

test("renders an aircraft detail page with view switcher, specs, JSON download, CTA, breadcrumb, and related designs", async () => {
  const downloadSpy = vi
    .spyOn(downloadModule, "downloadJson")
    .mockImplementation(() => {});
  const user = userEvent.setup();
  renderGallery("/gallery/single-piston-prop");

  expect(
    screen.getByRole("heading", { level: 1, name: "Single piston prop" })
  ).toBeVisible();

  const breadcrumb = screen.getByRole("navigation", { name: "Breadcrumb" });
  expect(
    within(breadcrumb).getByRole("link", { name: "Design gallery" })
  ).toHaveAttribute("href", "/gallery");

  const specsSection = screen.getByRole("region", { name: "Specifications" });
  expect(within(specsSection).getByText("Passengers")).toBeVisible();
  expect(within(specsSection).getByText("3")).toBeVisible();
  expect(within(specsSection).getByText("Crew")).toBeVisible();
  expect(within(specsSection).getByText("1")).toBeVisible();
  expect(within(specsSection).getByText("Lycoming IO-360-A4M")).toBeVisible();

  const renderSection = screen.getByRole("region", {
    name: "Single piston prop 3D render",
  });
  expect(within(renderSection).getByRole("img")).toHaveAttribute(
    "src",
    "/gallery/aircraft-single.webp"
  );
  await user.click(
    within(renderSection).getByRole("button", { name: "See-through" })
  );
  expect(within(renderSection).getByRole("img")).toHaveAttribute(
    "src",
    "/gallery/aircraft-single-xray.webp"
  );

  expect(
    screen.getByRole("link", { name: "Start an aircraft project" })
  ).toHaveAttribute("href", "/projects/create");

  await user.click(
    screen.getByRole("button", { name: "Download Single piston prop JSON" })
  );
  expect(downloadSpy).toHaveBeenCalledWith(
    "single-piston-prop.json",
    expect.objectContaining({ format: "ostrich-aircraft-design" })
  );

  const relatedSection = screen.getByRole("region", {
    name: "More aircraft designs",
  });
  expect(within(relatedSection).getAllByRole("article")).toHaveLength(3);
  expect(
    within(relatedSection).getByRole("link", { name: "Twin turboprop" })
  ).toHaveAttribute("href", "/gallery/twin-turboprop");
});

test("renders a drone detail page with drone CTA, JSON download, and related drones", async () => {
  const downloadSpy = vi
    .spyOn(downloadModule, "downloadJson")
    .mockImplementation(() => {});
  const user = userEvent.setup();
  renderGallery("/gallery/vtol-survey");

  expect(
    screen.getByRole("heading", { level: 1, name: "Standard VTOL survey" })
  ).toBeVisible();
  expect(
    screen.getByRole("link", { name: "Start a drone study" })
  ).toHaveAttribute("href", "/drones/create");

  await user.click(
    screen.getByRole("button", { name: "Download Standard VTOL survey JSON" })
  );
  expect(downloadSpy).toHaveBeenCalledWith(
    "vtol-survey.json",
    expect.objectContaining({ format: "ostrich-drone-study" })
  );

  const relatedSection = screen.getByRole("region", {
    name: "More drone designs",
  });
  expect(within(relatedSection).getAllByRole("article")).toHaveLength(3);
  expect(
    within(relatedSection).getByRole("link", { name: "Cargo VTOL" })
  ).toHaveAttribute("href", "/gallery/cargo-vtol");
});

test("renders the not-found view for an unknown gallery design ID", () => {
  renderGallery("/gallery/unknown-design");

  expect(
    screen.getByRole("heading", { level: 1, name: "Page not found" })
  ).toBeVisible();
});
