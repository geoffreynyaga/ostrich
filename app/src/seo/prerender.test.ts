import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import {
  emitPrerenderedPages,
  extractSitemapHtmlRoutes,
  renderRouteHtml,
} from "./prerender";

function parseHtml(html: string): Document {
  return new DOMParser().parseFromString(html, "text/html");
}

describe("extractSitemapHtmlRoutes", () => {
  test("extracts public HTML routes from public/sitemap.xml and skips non-HTML assets", () => {
    const sitemap = readFileSync("public/sitemap.xml", "utf8");
    const routes = extractSitemapHtmlRoutes(sitemap);
    expect(routes).toEqual(
      expect.arrayContaining([
        "/",
        "/gallery",
        "/drones",
        "/projects/create",
        "/drones/create",
      ])
    );
    expect(routes).not.toContain("/agents/drone-study.md");
  });

  test("deduplicates trailing slashes and ignores non-HTML extensions", () => {
    const xml = `
      <urlset>
        <url><loc>https://ostrich.aero/</loc></url>
        <url><loc>https://ostrich.aero/gallery/</loc></url>
        <url><loc>https://ostrich.aero/gallery</loc></url>
        <url><loc>https://ostrich.aero/guides/mtow</loc></url>
        <url><loc>https://ostrich.aero/agents/drone-study.md</loc></url>
        <url><loc>https://ostrich.aero/og-image.png</loc></url>
      </urlset>
    `;
    expect(extractSitemapHtmlRoutes(xml)).toEqual([
      "/",
      "/gallery",
      "/guides/mtow",
    ]);
  });
});

describe("renderRouteHtml", () => {
  const templateHtml = readFileSync("index.html", "utf8");

  test("renders route-specific metadata, canonical, OG/Twitter tags, and noscript content", () => {
    const html = renderRouteHtml(templateHtml, "/gallery", "https://ostrich.aero/");
    const doc = parseHtml(html);

    expect(doc.title).toBe("3D Aircraft and Drone Design Gallery — Ostrich");
    expect(
      doc.querySelector('meta[name="description"]')?.getAttribute("content")
    ).toContain("Explore 3D conceptual aircraft and drone designs");
    expect(
      doc.querySelector('meta[name="robots"]')?.getAttribute("content")
    ).toBe("index, follow");
    expect(
      doc.querySelector('link[rel="canonical"]')?.getAttribute("href")
    ).toBe("https://ostrich.aero/gallery");
    expect(
      doc.querySelector('meta[property="og:title"]')?.getAttribute("content")
    ).toBe("3D Aircraft and Drone Design Gallery — Ostrich");
    expect(
      doc.querySelector('meta[property="og:url"]')?.getAttribute("content")
    ).toBe("https://ostrich.aero/gallery");
    expect(
      doc.querySelector('meta[name="twitter:title"]')?.getAttribute("content")
    ).toBe("3D Aircraft and Drone Design Gallery — Ostrich");
    expect(html).toContain("<h1>3D Aircraft and Drone Design Gallery</h1>");
    expect(html).toContain('href="/projects/create"');
    expect(html).toContain("https://ostrich.aero/og-image.png");
    expect(html).not.toContain("https://ostrich.geoffreynyaga.com");
  });

  test("renders 404 HTML with noindex, nofollow and no canonical link", () => {
    const html = renderRouteHtml(templateHtml, "/404", "https://ostrich.aero");
    const doc = parseHtml(html);

    expect(doc.title).toBe("Page Not Found — Ostrich");
    expect(
      doc.querySelector('meta[name="robots"]')?.getAttribute("content")
    ).toBe("noindex, nofollow");
    expect(doc.querySelector('link[rel="canonical"]')).toBeNull();
    expect(html).toContain("<h1>Page not found</h1>");
  });
});

describe("emitPrerenderedPages", () => {
  let outDir: string;

  beforeEach(() => {
    outDir = mkdtempSync(join(tmpdir(), "ostrich-prerender-"));
    writeFileSync(resolve(outDir, "index.html"), readFileSync("index.html", "utf8"), "utf8");
  });

  afterEach(() => {
    rmSync(outDir, { recursive: true, force: true });
  });

  test("emits distinct static HTML files for every public route plus 404.html", () => {
    const sitemapPath = resolve("public/sitemap.xml");
    const sitemapRoutes = extractSitemapHtmlRoutes(
      readFileSync(sitemapPath, "utf8")
    );
    const emitted = emitPrerenderedPages({
      outDir,
      sitemapPath,
      siteUrl: "https://ostrich.geoffreynyaga.com",
    });

    const coreExpected = [
      {
        file: "index.html",
        title: "Free Open-Source Aircraft Design Software | Ostrich",
        canonical: "https://ostrich.geoffreynyaga.com/",
      },
      {
        file: "gallery/index.html",
        title: "3D Aircraft and Drone Design Gallery — Ostrich",
        canonical: "https://ostrich.geoffreynyaga.com/gallery",
      },
      {
        file: "drones/index.html",
        title: "Drone Design Studies — Fixed-Wing & VTOL UAV Sizing — Ostrich",
        canonical: "https://ostrich.geoffreynyaga.com/drones",
      },
      {
        file: "projects/create/index.html",
        title: "Create Aircraft Project — Ostrich",
        canonical: "https://ostrich.geoffreynyaga.com/projects/create",
      },
      {
        file: "drones/create/index.html",
        title: "Create Drone Study — Ostrich",
        canonical: "https://ostrich.geoffreynyaga.com/drones/create",
      },
    ];

    expect(emitted).toHaveLength(sitemapRoutes.length + 1);

    for (const { file, title, canonical } of coreExpected) {
      const fullPath = resolve(outDir, file);
      expect(existsSync(fullPath)).toBe(true);
      const doc = parseHtml(readFileSync(fullPath, "utf8"));
      expect(doc.title).toBe(title);
      expect(
        doc.querySelector('link[rel="canonical"]')?.getAttribute("href")
      ).toBe(canonical);
    }

    const seenTitles = new Set<string>();
    const seenDescriptions = new Set<string>();

    for (const route of sitemapRoutes) {
      const file =
        route === "/" ? "index.html" : `${route.replace(/^\/+/, "")}/index.html`;
      const fullPath = resolve(outDir, file);
      expect(existsSync(fullPath)).toBe(true);
      const doc = parseHtml(readFileSync(fullPath, "utf8"));
      const description =
        doc.querySelector('meta[name="description"]')?.getAttribute("content") ??
        "";

      expect(doc.title.length).toBeGreaterThan(5);
      expect(description.length).toBeGreaterThan(20);
      expect(
        doc.querySelector('link[rel="canonical"]')?.getAttribute("href")
      ).toBe(`https://ostrich.geoffreynyaga.com${route}`);
      expect(
        doc.querySelector('meta[name="robots"]')?.getAttribute("content")
      ).toBe("index, follow");

      seenTitles.add(doc.title);
      seenDescriptions.add(description);
    }

    expect(seenTitles.size).toBe(sitemapRoutes.length);
    expect(seenDescriptions.size).toBe(sitemapRoutes.length);
    expect(existsSync(resolve(outDir, "agents/drone-study.md/index.html"))).toBe(
      false
    );

    const notFoundPath = resolve(outDir, "404.html");
    expect(existsSync(notFoundPath)).toBe(true);
    const notFoundDoc = parseHtml(readFileSync(notFoundPath, "utf8"));
    expect(notFoundDoc.title).toBe("Page Not Found — Ostrich");
    expect(
      notFoundDoc.querySelector('meta[name="robots"]')?.getAttribute("content")
    ).toBe("noindex, nofollow");
    expect(notFoundDoc.querySelector('link[rel="canonical"]')).toBeNull();
  });

  test("public/_redirects falls back SPA dynamic routes without swallowing unknown 404s", () => {
    const redirects = readFileSync("public/_redirects", "utf8");
    const lines = redirects
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#"));

    expect(lines.some((line) => line.startsWith("/* "))).toBe(false);
    expect(redirects).toMatch(/^\/projects\s+\/index\.html\s+200$/m);
    expect(redirects).toMatch(/^\/projects\/\*\s+\/index\.html\s+200$/m);
    expect(redirects).toMatch(/^\/drones\/\*\s+\/index\.html\s+200$/m);
    expect(redirects).toMatch(/^\/gallery\/\*\s+\/index\.html\s+200$/m);
    expect(redirects).toMatch(/^\/calculators\/\*\s+\/index\.html\s+200$/m);
    expect(redirects).toMatch(/^\/guides\/\*\s+\/index\.html\s+200$/m);
  });
});
