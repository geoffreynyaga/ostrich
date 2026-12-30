import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter } from "react-router-dom";

import { GALLERY_DESIGNS } from "../screens/gallery/galleryData";
import { GUIDES } from "../screens/guides/guideData";
import { resolveRouteMetadata } from "./metadata";
import { RouteMetadata } from "./RouteMetadata";

describe("resolveRouteMetadata", () => {
  const origin = "https://ostrich.aero";

  test("marks public entry routes as indexable with self canonicals", () => {
    expect(resolveRouteMetadata("/", origin)).toMatchObject({
      title: "Free Open-Source Aircraft Design Software | Ostrich",
      description:
        "Design aircraft and fixed-wing drones in your browser. Calculate takeoff weight, wing area, power requirements and flight performance with free, open-source software.",
      canonical: "https://ostrich.aero/",
      robots: "index, follow",
    });

    expect(resolveRouteMetadata("/drones", origin)).toMatchObject({
      title: "Drone Design Studies — Fixed-Wing & VTOL UAV Sizing — Ostrich",
      canonical: "https://ostrich.aero/drones",
      robots: "index, follow",
    });

    expect(resolveRouteMetadata("/projects/create/", origin)).toMatchObject({
      title: "Create Aircraft Project — Ostrich",
      canonical: "https://ostrich.aero/projects/create",
      robots: "index, follow",
    });

    expect(resolveRouteMetadata("/drones/create", origin)).toMatchObject({
      title: "Create Drone Study — Ostrich",
      canonical: "https://ostrich.aero/drones/create",
      robots: "index, follow",
    });

    expect(resolveRouteMetadata("/gallery", origin)).toMatchObject({
      title: "3D Aircraft and Drone Design Gallery — Ostrich",
      canonical: "https://ostrich.aero/gallery",
      robots: "index, follow",
    });

    expect(resolveRouteMetadata("/calculators", origin)).toMatchObject({
      title:
        "Aircraft Engineering Calculators — Wing Loading, Stall Speed & MTOW — Ostrich",
      canonical: "https://ostrich.aero/calculators",
      robots: "index, follow",
    });

    expect(
      resolveRouteMetadata("/calculators/wing-loading", origin)
    ).toMatchObject({
      title:
        "Aircraft Wing Loading Calculator (W/S) — Metric & Imperial — Ostrich",
      canonical: "https://ostrich.aero/calculators/wing-loading",
      robots: "index, follow",
    });

    expect(
      resolveRouteMetadata("/calculators/stall-speed", origin)
    ).toMatchObject({
      title: "Aircraft Stall Speed Calculator (ISA Altitude & CLmax) — Ostrich",
      canonical: "https://ostrich.aero/calculators/stall-speed",
      robots: "index, follow",
    });

    expect(resolveRouteMetadata("/calculators/mtow", origin)).toMatchObject({
      title:
        "Aircraft MTOW Calculator — Iterative Takeoff Weight Sizing — Ostrich",
      canonical: "https://ostrich.aero/calculators/mtow",
      robots: "index, follow",
    });

    expect(resolveRouteMetadata("/guides", origin)).toMatchObject({
      title: "Aircraft and Drone Design Guides — Ostrich",
      canonical: "https://ostrich.aero/guides",
      robots: "index, follow",
    });
  });

  test("resolves unique indexable metadata for every engineering guide and 404s unknown slugs", () => {
    const titles = new Set<string>();
    const descriptions = new Set<string>();

    for (const guide of GUIDES) {
      const metadata = resolveRouteMetadata(`/guides/${guide.slug}/`, origin);
      expect(metadata).toEqual({
        title: guide.seoTitle,
        description: guide.seoDescription,
        canonical: `https://ostrich.aero/guides/${guide.slug}`,
        robots: "index, follow",
      });
      titles.add(metadata.title);
      descriptions.add(metadata.description);
    }

    expect(titles.size).toBe(GUIDES.length);
    expect(descriptions.size).toBe(GUIDES.length);

    expect(resolveRouteMetadata("/guides/unknown-guide", origin)).toMatchObject({
      title: "Page Not Found — Ostrich",
      canonical: null,
      robots: "noindex, nofollow",
    });
  });

  test("sets sheet and drone step titles and marks browser-local IDs noindex", () => {
    expect(resolveRouteMetadata("/projects/kestrel/sref", origin)).toMatchObject(
      {
        title: "Wing Area & Power Sizing — Ostrich",
        description: expect.stringMatching(
          /Design aircraft and fixed-wing drones.*takeoff weight.*wing area/i
        ),
        canonical: "https://ostrich.aero/",
        robots: "noindex, follow",
      }
    );

    expect(
      resolveRouteMetadata("/projects/kestrel/performance/cruise", origin)
    ).toMatchObject({
      title: "Cruise Performance — Ostrich",
      robots: "noindex, follow",
    });

    expect(resolveRouteMetadata("/drones/study-1/sizing", origin)).toMatchObject(
      {
        title: "Sizing — Drone Study — Ostrich",
        canonical: "https://ostrich.aero/drones",
        robots: "noindex, follow",
      }
    );
  });

  test("marks unknown paths noindex, nofollow with no canonical", () => {
    expect(resolveRouteMetadata("/does-not-exist", origin)).toMatchObject({
      title: "Page Not Found — Ostrich",
      canonical: null,
      robots: "noindex, nofollow",
    });

    expect(
      resolveRouteMetadata("/gallery/does-not-exist", origin)
    ).toMatchObject({
      title: "Page Not Found — Ostrich",
      canonical: null,
      robots: "noindex, nofollow",
    });
  });

  test("gives every gallery design route unique metadata, self canonical, and indexable robots", () => {
    const titles = new Set<string>();
    const descriptions = new Set<string>();

    for (const design of GALLERY_DESIGNS) {
      const meta = resolveRouteMetadata(`/gallery/${design.id}`, origin);
      expect(meta).toMatchObject({
        canonical: `${origin}/gallery/${design.id}`,
        robots: "index, follow",
      });
      expect(meta.title).toContain(design.name);
      expect(meta.description).toContain(design.name);
      titles.add(meta.title);
      descriptions.add(meta.description);
    }

    expect(titles.size).toBe(GALLERY_DESIGNS.length);
    expect(descriptions.size).toBe(GALLERY_DESIGNS.length);
  });
});

describe("RouteMetadata", () => {
  afterEach(() => {
    document.title = "";
    document.head.innerHTML = "";
  });

  test("updates document head tags for public routes and removes canonical on 404", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/drones"]}>
        <RouteMetadata />
        <Link to="/missing-page">Missing</Link>
      </MemoryRouter>
    );

    expect(document.title).toBe(
      "Drone Design Studies — Fixed-Wing & VTOL UAV Sizing — Ostrich"
    );
    expect(
      document.head
        .querySelector('meta[name="robots"]')
        ?.getAttribute("content")
    ).toBe("index, follow");
    expect(
      document.head
        .querySelector('link[rel="canonical"]')
        ?.getAttribute("href")
    ).toBe("https://ostrich.geoffreynyaga.com/drones");

    await user.click(screen.getByRole("link", { name: "Missing" }));

    expect(document.title).toBe("Page Not Found — Ostrich");
    expect(
      document.head
        .querySelector('meta[name="robots"]')
        ?.getAttribute("content")
    ).toBe("noindex, nofollow");
    expect(
      document.head.querySelector('link[rel="canonical"]')
    ).not.toBeInTheDocument();
  });

  test("sets self-referencing canonical for gallery design routes and clears it for unknown gallery IDs", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/gallery/single-piston-prop"]}>
        <RouteMetadata />
        <Link to="/gallery/unknown-design">Unknown design</Link>
      </MemoryRouter>
    );

    expect(document.title).toBe(
      "Single piston prop — 3D Aircraft Design — Ostrich"
    );
    expect(
      document.head
        .querySelector('meta[name="robots"]')
        ?.getAttribute("content")
    ).toBe("index, follow");
    expect(
      document.head
        .querySelector('link[rel="canonical"]')
        ?.getAttribute("href")
    ).toBe("https://ostrich.geoffreynyaga.com/gallery/single-piston-prop");

    await user.click(screen.getByRole("link", { name: "Unknown design" }));

    expect(document.title).toBe("Page Not Found — Ostrich");
    expect(
      document.head
        .querySelector('meta[name="robots"]')
        ?.getAttribute("content")
    ).toBe("noindex, nofollow");
    expect(
      document.head.querySelector('link[rel="canonical"]')
    ).not.toBeInTheDocument();
  });
});
