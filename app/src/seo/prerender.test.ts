import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { GALLERY_DESIGNS } from "../screens/gallery/galleryData";
import { GUIDES } from "../screens/guides/guideData";
import { renderEngineeringMethodsMarkdown } from "./engineeringMethodsMarkdown";
import {
  emitPrerenderedPages,
  extractSitemapHtmlRoutes,
  renderRouteHtml,
} from "./prerender";

const SITE = "https://ostrich.geoffreynyaga.com";
const sitemap = readFileSync("public/sitemap.xml", "utf8");
const parseHtml = (html: string) =>
  new DOMParser().parseFromString(html, "text/html");

test("every public address has its own page for search engines", () => {
  const routes = extractSitemapHtmlRoutes(sitemap);
  expect([...routes].sort()).toEqual(
    [
      "/",
      "/calculators",
      "/calculators/mtow",
      "/calculators/stall-speed",
      "/calculators/wing-loading",
      "/drones",
      "/drones/create",
      "/gallery",
      "/guides",
      "/projects/create",
      ...GALLERY_DESIGNS.map(({ id }) => `/gallery/${id}`),
      ...GUIDES.map(({ slug }) => `/guides/${slug}`),
    ].sort()
  );
  for (const [, file] of sitemap.matchAll(/<loc>[^<]*?(\/agents\/[^<]+)<\/loc>/g))
    expect(existsSync(`public${file}`), file).toBe(true);

  const outDir = mkdtempSync(join(tmpdir(), "ostrich-prerender-"));
  try {
    writeFileSync(join(outDir, "index.html"), readFileSync("index.html", "utf8"));
    emitPrerenderedPages({
      outDir,
      sitemapPath: resolve("public/sitemap.xml"),
      siteUrl: SITE,
    });
    const page = (file: string) =>
      parseHtml(readFileSync(join(outDir, file), "utf8"));
    const meta = (doc: Document, name: string) =>
      doc.querySelector(`meta[name="${name}"]`)?.getAttribute("content");
    const canonical = (doc: Document) =>
      doc.querySelector('link[rel="canonical"]')?.getAttribute("href");

    const pages = routes.map((route) => {
      const doc = page(route === "/" ? "index.html" : `${route.slice(1)}.html`);
      expect(canonical(doc)).toBe(`${SITE}${route}`);
      expect(meta(doc, "robots")).toBe("index, follow");
      return { title: doc.title, description: meta(doc, "description") };
    });
    expect(new Set(pages.map(({ title }) => title)).size).toBe(routes.length);
    expect(new Set(pages.map(({ description }) => description)).size).toBe(
      routes.length
    );

    const missing = page("404.html");
    expect(meta(missing, "robots")).toBe("noindex, nofollow");
    expect(canonical(missing)).toBeUndefined();
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});

test("a page carries its content without JavaScript on any host", () => {
  const read = (route: string) => {
    const html = renderRouteHtml(
      readFileSync("index.html", "utf8"),
      route,
      "https://ostrich.aero/"
    );
    expect(html).not.toContain(SITE);
    const doc = parseHtml(html);
    const data = JSON.parse(
      doc.querySelector('script[type="application/ld+json"]')!.textContent!
    ) as { "@graph": { "@type": string }[] };
    return { body: doc.body, types: data["@graph"].map((node) => node["@type"]) };
  };

  const guide = read("/guides/estimate-aircraft-mtow");
  expect(guide.body.textContent).toContain("Iterative takeoff weight balance");
  expect(guide.body.textContent).toContain("Raymer Table 3.1");
  expect(guide.body.querySelector('a[href="/calculators/mtow"]')).not.toBeNull();
  expect(guide.types).toContain("TechArticle");

  const design = read("/gallery/vtol-survey");
  expect(design.body.textContent).toContain("Standard VTOL survey");
  expect(design.body.textContent).toContain("2.95 m");
  expect(design.body.textContent).toContain("8.13 kg");
  expect(design.types).toContain("CreativeWork");
});

test("the published engineering methods match the guides", () => {
  expect(readFileSync("public/agents/engineering-methods.md", "utf8")).toBe(
    renderEngineeringMethodsMarkdown()
  );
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
