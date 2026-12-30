import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { renderEngineeringMethodsMarkdown } from "./engineeringMethodsMarkdown";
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
    expect(doc.querySelector('script[type="application/ld+json"]')).toBeNull();
    expect(html).toContain("<h1>Page not found</h1>");
  });

  test("prerenders full engineering guide content, equations, references, and TechArticle JSON-LD", () => {
    const html = renderRouteHtml(
      templateHtml,
      "/guides/estimate-aircraft-mtow",
      "https://ostrich.aero"
    );
    const doc = parseHtml(html);

    expect(html).toContain(
      "<h1>How to estimate aircraft maximum takeoff weight</h1>"
    );
    expect(html).toContain("<h2>Governing equations</h2>");
    expect(html).toContain("Iterative takeoff weight balance");
    expect(html).toContain("Raymer Table 3.1");
    expect(html).toContain('href="/calculators/mtow"');
    expect(html).toContain('href="/agents/engineering-methods.md"');

    const jsonLdTag = doc.querySelector('script[type="application/ld+json"]');
    expect(jsonLdTag).not.toBeNull();
    const jsonLd = JSON.parse(jsonLdTag!.textContent ?? "{}") as {
      "@graph": Array<{ "@type": string; headline?: string; citation?: string[] }>;
    };
    const article = jsonLd["@graph"].find(
      (node) => node["@type"] === "TechArticle"
    );
    expect(article?.headline).toBe(
      "How to estimate aircraft maximum takeoff weight"
    );
    expect(article?.citation?.length).toBeGreaterThan(0);
  });

  test("prerenders calculator details with WebApplication JSON-LD and paired guide link", () => {
    const html = renderRouteHtml(
      templateHtml,
      "/calculators/wing-loading",
      "https://ostrich.aero"
    );
    const doc = parseHtml(html);

    expect(html).toContain("Aircraft wing loading calculator");
    expect(html).toContain('href="/guides/size-aircraft-wing"');

    const jsonLdTag = doc.querySelector('script[type="application/ld+json"]');
    expect(jsonLdTag).not.toBeNull();
    const jsonLd = JSON.parse(jsonLdTag!.textContent ?? "{}") as {
      "@graph": Array<{ "@type": string; name?: string }>;
    };
    expect(
      jsonLd["@graph"].some((node) => node["@type"] === "WebApplication")
    ).toBe(true);
  });

  test("prerenders gallery design specs with CreativeWork JSON-LD", () => {
    const html = renderRouteHtml(
      templateHtml,
      "/gallery/vtol-survey",
      "https://ostrich.aero"
    );
    const doc = parseHtml(html);

    expect(html).toContain("<table>");
    const jsonLdTag = doc.querySelector('script[type="application/ld+json"]');
    expect(jsonLdTag).not.toBeNull();
    const jsonLd = JSON.parse(jsonLdTag!.textContent ?? "{}") as {
      "@graph": Array<{ "@type": string }>;
    };
    expect(
      jsonLd["@graph"].some((node) => node["@type"] === "CreativeWork")
    ).toBe(true);
  });
});

describe("agent discovery artifacts", () => {
  test("public/agents/engineering-methods.md stays synchronized with guideData and calculator catalog", () => {
    const onDisk = readFileSync("public/agents/engineering-methods.md", "utf8");
    expect(onDisk).toBe(renderEngineeringMethodsMarkdown());
  });

  test("public/llms.txt lists guides, calculators, 3D gallery, and agent Markdown references", () => {
    const llms = readFileSync("public/llms.txt", "utf8");
    expect(llms).toContain("https://ostrich.geoffreynyaga.com/guides");
    expect(llms).toContain("https://ostrich.geoffreynyaga.com/calculators");
    expect(llms).toContain("https://ostrich.geoffreynyaga.com/gallery");
    expect(llms).toContain(
      "https://ostrich.geoffreynyaga.com/agents/engineering-methods.md"
    );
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
        file: "gallery.html",
        title: "3D Aircraft and Drone Design Gallery — Ostrich",
        canonical: "https://ostrich.geoffreynyaga.com/gallery",
      },
      {
        file: "drones.html",
        title: "Drone Design Studies — Fixed-Wing & VTOL UAV Sizing — Ostrich",
        canonical: "https://ostrich.geoffreynyaga.com/drones",
      },
      {
        file: "projects/create.html",
        title: "Create Aircraft Project — Ostrich",
        canonical: "https://ostrich.geoffreynyaga.com/projects/create",
      },
      {
        file: "drones/create.html",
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
        route === "/" ? "index.html" : `${route.replace(/^\/+/, "")}.html`;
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
    expect(existsSync(resolve(outDir, "agents/drone-study.md.html"))).toBe(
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

  test("public/_redirects serves the app at project and study addresses only", () => {
    const rules = readFileSync("public/_redirects", "utf8")
      .split("\n")
      .filter((line) => line.trim())
      .map((line) => line.trim().split(/\s+/));
    const sources = rules.map(([from]) => from);

    // Cloudflare Pages ignores a wildcard rule that targets /index.html.
    expect(rules.filter(([, to]) => to.endsWith("/index.html"))).toEqual([]);
    expect(rules).toContainEqual(["/projects", "/", "200"]);
    expect(rules).toContainEqual(["/projects/*", "/", "200"]);
    expect(rules).toContainEqual(["/drones/*", "/", "200"]);
    expect(sources).not.toContain("/*");

    // A 200 wildcard hides the files under it unless an earlier rule names them.
    const wildcards = sources.filter((from) => from.endsWith("/*"));
    const hidden = extractSitemapHtmlRoutes(
      readFileSync("public/sitemap.xml", "utf8")
    ).filter((route) =>
      wildcards.some(
        (from) =>
          route.startsWith(from.slice(0, -1)) &&
          !sources.slice(0, sources.indexOf(from)).includes(route)
      )
    );
    expect(hidden).toEqual([]);
    expect(sources.indexOf("/drones/aircraft/*")).toBeLessThan(
      sources.indexOf("/drones/*")
    );
  });
});
