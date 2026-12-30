import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import {
  CALCULATOR_CATALOG,
  getCalculatorById,
  type CalculatorMeta,
} from "../screens/calculators/catalog";
import {
  formatFormLabel,
  GALLERY_DESIGNS,
  getGalleryDesignById,
  type GalleryDesign,
} from "../screens/gallery/galleryData";
import {
  getGuideBySlug,
  GUIDES,
  type Guide,
} from "../screens/guides/guideData";
import { resolveRouteMetadata, type PageMetadata } from "./metadata";
import {
  DEFAULT_SITE_URL,
  normalizeSiteUrl,
  rewriteSiteOrigin,
  toAbsoluteUrl,
} from "./siteUrl";

const PUBLIC_NAV_LINKS: ReadonlyArray<{ href: string; label: string }> = [
  { href: "/", label: "Home" },
  { href: "/guides", label: "Aircraft and drone design guides" },
  { href: "/calculators", label: "Aircraft engineering calculators" },
  { href: "/gallery", label: "3D aircraft and drone gallery" },
  { href: "/drones", label: "Drone design studies" },
  { href: "/projects/create", label: "Create an aircraft project" },
  { href: "/drones/create", label: "Create a drone study" },
  { href: "/agents/engineering-methods.md", label: "Markdown engineering methods reference" },
  { href: "/agents/drone-study.md", label: "Agent guide for drone study files" },
];

const HTML_ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPE_MAP[char] ?? char);
}

function serializeJsonLd(payload: unknown): string {
  return JSON.stringify(payload, null, 2).replace(/</g, "\\u003c");
}

function normalizeRoutePath(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed || "/";
}

function isNonHtmlAssetPath(pathname: string): boolean {
  const lastSegment = pathname.split("/").pop() ?? "";
  const match = /\.([a-z0-9]+)$/i.exec(lastSegment);
  if (!match) return false;
  const ext = match[1].toLowerCase();
  return ext !== "html" && ext !== "htm";
}

/**
 * Extract unique public HTML route paths from a sitemap.xml document,
 * skipping non-HTML static assets such as Markdown guides.
 */
export function extractSitemapHtmlRoutes(sitemapXml: string): string[] {
  const routes: string[] = [];
  const seen = new Set<string>();
  const locPattern = /<loc>\s*([^<\s]+)\s*<\/loc>/gi;

  let match: RegExpExecArray | null;
  while ((match = locPattern.exec(sitemapXml)) !== null) {
    const rawUrl = match[1].trim();
    if (!rawUrl) continue;
    let pathname: string;
    try {
      pathname = new URL(rawUrl).pathname;
    } catch {
      continue;
    }
    const normalized = normalizeRoutePath(pathname);
    if (isNonHtmlAssetPath(normalized)) continue;
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    routes.push(normalized);
  }

  return routes;
}

/**
 * Map a route path to its static HTML output file path inside `outDir`.
 * Cloudflare Pages serves `gallery.html` at `/gallery`, but redirects
 * `gallery/index.html` to `/gallery/`, which is not the canonical URL.
 */
export function routeToOutputPath(outDir: string, routePath: string): string {
  const normalized = normalizeRoutePath(routePath);
  if (normalized === "/") {
    return resolve(outDir, "index.html");
  }
  return resolve(outDir, `${normalized.replace(/^\/+/, "")}.html`);
}

function upsertHeadTag(
  html: string,
  pattern: RegExp,
  replacement: string
): string {
  if (pattern.test(html)) {
    return html.replace(pattern, () => replacement);
  }
  return html.replace(/<\/head>/i, `    ${replacement}\n  </head>`);
}

function removeHeadTag(html: string, pattern: RegExp): string {
  return html.replace(pattern, "");
}

function headingForRoute(routePath: string, title: string): string {
  const normalized = normalizeRoutePath(routePath);
  if (normalized === "/") {
    return "Aircraft and drone design software";
  }
  if (normalized === "/404") {
    return "Page not found";
  }
  return title.replace(/\s+[—|]\s+Ostrich$/, "");
}

function renderNavBlock(): string {
  const linksMarkup = PUBLIC_NAV_LINKS.map(
    ({ href, label }) =>
      `            <li><a href="${escapeHtml(href)}">${escapeHtml(label)}</a></li>`
  ).join("\n");

  return [
    '        <nav aria-label="Public routes">',
    "          <ul>",
    linksMarkup,
    "          </ul>",
    "        </nav>",
  ].join("\n");
}

function renderGuideStaticContent(guide: Guide): string {
  const answerParagraphs = guide.whatItAnswers
    .map((p) => `          <p>${escapeHtml(p)}</p>`)
    .join("\n");

  const equationSections = guide.equations
    .map((eq) => {
      const rows = eq.variables
        .map(
          (v) =>
            `                <tr><td><code>${escapeHtml(v.symbolTex)}</code></td><td>${escapeHtml(v.meaning)}</td><td>${escapeHtml(v.units)}</td></tr>`
        )
        .join("\n");
      return [
        "          <article>",
        `            <h3>${escapeHtml(eq.title)}</h3>`,
        `            <p>${escapeHtml(eq.texLabel)}</p>`,
        `            <pre><code>${escapeHtml(eq.tex)}</code></pre>`,
        `            <p>${escapeHtml(eq.explanation)}</p>`,
        "            <table>",
        "              <thead><tr><th>Symbol</th><th>Meaning</th><th>Units</th></tr></thead>",
        "              <tbody>",
        rows,
        "              </tbody>",
        "            </table>",
        "          </article>",
      ].join("\n");
    })
    .join("\n");

  const tradeoffsMarkup = guide.tradeoffs
    .map(
      (item) =>
        `            <li><h3>${escapeHtml(item.heading)}</h3><p>${escapeHtml(item.body)}</p></li>`
    )
    .join("\n");

  const referencesMarkup = guide.references
    .map((ref) => `            <li>${escapeHtml(ref)}</li>`)
    .join("\n");

  const actionsMarkup = [guide.primaryAction, ...guide.secondaryActions]
    .map(
      (action) =>
        `            <li><a href="${escapeHtml(action.to)}">${escapeHtml(action.label)}</a></li>`
    )
    .join("\n");

  const relatedMarkup = guide.relatedSlugs
    .map((slug) => getGuideBySlug(slug))
    .filter((item): item is Guide => item !== undefined)
    .map(
      (item) =>
        `            <li><a href="/guides/${escapeHtml(item.slug)}">${escapeHtml(item.title)}</a> — ${escapeHtml(item.summary)}</li>`
    )
    .join("\n");

  return [
    "      <article>",
    `        <h1>${escapeHtml(guide.title)}</h1>`,
    `        <p>${escapeHtml(guide.summary)}</p>`,
    "        <section>",
    "          <h2>What this calculation answers</h2>",
    answerParagraphs,
    "        </section>",
    "        <section>",
    "          <h2>Governing equations</h2>",
    equationSections,
    "        </section>",
    "        <section>",
    "          <h2>Typical design trade-offs</h2>",
    "          <ul>",
    tradeoffsMarkup,
    "          </ul>",
    "        </section>",
    "        <section>",
    "          <h2>References</h2>",
    "          <ul>",
    referencesMarkup,
    "          </ul>",
    "        </section>",
    "        <section>",
    "          <h2>Apply this in Ostrich</h2>",
    "          <ul>",
    actionsMarkup,
    "          </ul>",
    "        </section>",
    ...(relatedMarkup
      ? [
          "        <section>",
          "          <h2>Related guides</h2>",
          "          <ul>",
          relatedMarkup,
          "          </ul>",
          "        </section>",
        ]
      : []),
    "      </article>",
  ].join("\n");
}

function renderGuidesIndexStaticContent(): string {
  const items = GUIDES.map(
    (guide) =>
      `            <li><a href="/guides/${escapeHtml(guide.slug)}">${escapeHtml(guide.title)}</a> (${escapeHtml(guide.category)}) — ${escapeHtml(guide.summary)}</li>`
  ).join("\n");

  return [
    "      <section>",
    "        <h2>Available engineering guides</h2>",
    "        <ul>",
    items,
    "        </ul>",
    "      </section>",
  ].join("\n");
}

function renderCalculatorsIndexStaticContent(): string {
  const items = CALCULATOR_CATALOG.map(
    (calc) =>
      `            <li><a href="${escapeHtml(calc.path)}">${escapeHtml(calc.name)}</a> — ${escapeHtml(calc.summary)} Formula: <code>${escapeHtml(calc.tex)}</code>.</li>`
  ).join("\n");

  return [
    "      <section>",
    "        <h2>Available browser calculators</h2>",
    "        <ul>",
    items,
    "        </ul>",
    "      </section>",
  ].join("\n");
}

function renderCalculatorStaticContent(calc: CalculatorMeta): string {
  const outputs = calc.outputs
    .map((output) => `            <li>${escapeHtml(output)}</li>`)
    .join("\n");

  return [
    "      <section>",
    `        <h2>${escapeHtml(calc.name)}</h2>`,
    `        <p>${escapeHtml(calc.summary)}</p>`,
    `        <pre><code>${escapeHtml(calc.tex)}</code></pre>`,
    "        <h3>Calculated outputs</h3>",
    "        <ul>",
    outputs,
    "        </ul>",
    `        <p>Full engineering method guide: <a href="/guides/${escapeHtml(calc.guideSlug)}">${escapeHtml(calc.guideTitle)}</a>.</p>`,
    "      </section>",
  ].join("\n");
}

function renderGalleryIndexStaticContent(): string {
  const items = GALLERY_DESIGNS.map(
    (design) =>
      `            <li><a href="/gallery/${escapeHtml(design.id)}">${escapeHtml(design.name)}</a> (${escapeHtml(formatFormLabel(design.form))}) — ${escapeHtml(design.summary)}</li>`
  ).join("\n");

  return [
    "      <section>",
    "        <h2>3D aircraft and drone designs</h2>",
    "        <ul>",
    items,
    "        </ul>",
    "      </section>",
  ].join("\n");
}

function renderGalleryDesignStaticContent(design: GalleryDesign): string {
  const specs = design.specs
    .map(
      (spec) =>
        `              <tr><th>${escapeHtml(spec.label)}</th><td>${escapeHtml(spec.value)}</td></tr>`
    )
    .join("\n");

  return [
    "      <section>",
    `        <h2>${escapeHtml(design.name)} (${escapeHtml(formatFormLabel(design.form))})</h2>`,
    `        <p>${escapeHtml(design.summary)}</p>`,
    "        <table>",
    "          <tbody>",
    specs,
    "          </tbody>",
    "        </table>",
    "      </section>",
  ].join("\n");
}

function renderNoscriptBlock(
  routePath: string,
  title: string,
  description: string
): string {
  const normalized = normalizeRoutePath(routePath);
  const nav = renderNavBlock();

  const guideMatch = /^\/guides\/([^/]+)$/.exec(normalized);
  if (guideMatch) {
    const guide = getGuideBySlug(guideMatch[1]);
    if (guide) {
      return [
        "<noscript>",
        "      <main>",
        renderGuideStaticContent(guide),
        nav,
        "      </main>",
        "    </noscript>",
      ].join("\n");
    }
  }

  const heading = headingForRoute(normalized, title);
  const guidance =
    normalized === "/404"
      ? "The page you requested does not exist. Use the links below to return to Ostrich."
      : "Enable JavaScript to run the interactive workspace and 3D viewer.";

  let detailSection = "";
  if (normalized === "/guides") {
    detailSection = renderGuidesIndexStaticContent();
  } else if (normalized === "/calculators") {
    detailSection = renderCalculatorsIndexStaticContent();
  } else if (normalized === "/gallery") {
    detailSection = renderGalleryIndexStaticContent();
  } else {
    const calcMatch = /^\/calculators\/([^/]+)$/.exec(normalized);
    if (calcMatch) {
      const calc = getCalculatorById(calcMatch[1]);
      if (calc) detailSection = renderCalculatorStaticContent(calc);
    }
    const galleryMatch = /^\/gallery\/([^/]+)$/.exec(normalized);
    if (galleryMatch) {
      const design = getGalleryDesignById(galleryMatch[1]);
      if (design) detailSection = renderGalleryDesignStaticContent(design);
    }
  }

  return [
    "<noscript>",
    "      <main>",
    `        <h1>${escapeHtml(heading)}</h1>`,
    `        <p>${escapeHtml(description)}</p>`,
    ...(detailSection ? [detailSection] : []),
    `        <p>${escapeHtml(guidance)}</p>`,
    nav,
    "      </main>",
    "    </noscript>",
  ].join("\n");
}

function breadcrumbList(
  items: ReadonlyArray<{ name: string; path: string }>,
  siteUrl: string
) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: toAbsoluteUrl(item.path, siteUrl),
    })),
  };
}

function buildRouteJsonLd(
  routePath: string,
  meta: PageMetadata,
  siteUrl: string
): unknown | null {
  const normalized = normalizeRoutePath(routePath);

  if (normalized === "/404" || meta.robots.includes("noindex")) {
    return null;
  }

  if (normalized === "/") {
    return null; // Keep the WebApplication JSON-LD from index.html
  }

  const pageUrl = meta.canonical ?? toAbsoluteUrl(normalized, siteUrl);

  const guideMatch = /^\/guides\/([^/]+)$/.exec(normalized);
  if (guideMatch) {
    const guide = getGuideBySlug(guideMatch[1]);
    if (guide) {
      return {
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "TechArticle",
            headline: guide.title,
            name: guide.title,
            description: guide.seoDescription,
            url: pageUrl,
            articleSection: guide.category,
            about: [
              "Conceptual aircraft design",
              "Unmanned aerial system sizing",
              guide.category,
            ],
            citation: guide.references,
            author: {
              "@type": "Organization",
              name: "Ostrich",
              url: toAbsoluteUrl("/", siteUrl),
            },
            publisher: {
              "@type": "Organization",
              name: "Ostrich",
              url: toAbsoluteUrl("/", siteUrl),
            },
            isPartOf: {
              "@type": "CollectionPage",
              name: "Aircraft and Drone Design Guides",
              url: toAbsoluteUrl("/guides", siteUrl),
            },
          },
          breadcrumbList(
            [
              { name: "Ostrich", path: "/" },
              { name: "Guides", path: "/guides" },
              { name: guide.title, path: `/guides/${guide.slug}` },
            ],
            siteUrl
          ),
        ],
      };
    }
  }

  if (normalized === "/guides") {
    return {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: "Aircraft and drone design guides",
      description: meta.description,
      url: pageUrl,
      mainEntity: {
        "@type": "ItemList",
        itemListElement: GUIDES.map((guide, index) => ({
          "@type": "ListItem",
          position: index + 1,
          name: guide.title,
          url: toAbsoluteUrl(`/guides/${guide.slug}`, siteUrl),
        })),
      },
    };
  }

  const calcMatch = /^\/calculators\/([^/]+)$/.exec(normalized);
  if (calcMatch) {
    const calc = getCalculatorById(calcMatch[1]);
    if (calc) {
      return {
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "WebApplication",
            name: calc.name,
            description: meta.description,
            url: pageUrl,
            applicationCategory: "DesignApplication",
            operatingSystem: "Web",
            isAccessibleForFree: true,
            featureList: calc.outputs,
            isPartOf: {
              "@type": "WebApplication",
              name: "Ostrich",
              url: toAbsoluteUrl("/", siteUrl),
            },
          },
          breadcrumbList(
            [
              { name: "Ostrich", path: "/" },
              { name: "Calculators", path: "/calculators" },
              { name: calc.name, path: calc.path },
            ],
            siteUrl
          ),
        ],
      };
    }
  }

  if (normalized === "/calculators") {
    return {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: "Aircraft engineering calculators",
      description: meta.description,
      url: pageUrl,
      mainEntity: {
        "@type": "ItemList",
        itemListElement: CALCULATOR_CATALOG.map((calc, index) => ({
          "@type": "ListItem",
          position: index + 1,
          name: calc.name,
          url: toAbsoluteUrl(calc.path, siteUrl),
        })),
      },
    };
  }

  const galleryMatch = /^\/gallery\/([^/]+)$/.exec(normalized);
  if (galleryMatch) {
    const design = getGalleryDesignById(galleryMatch[1]);
    if (design) {
      return {
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "CreativeWork",
            name: design.name,
            description: design.summary,
            url: pageUrl,
            image: design.views.map((view) =>
              toAbsoluteUrl(view.src, siteUrl)
            ),
            keywords: [
              design.type === "aircraft" ? "aircraft design" : "drone design",
              formatFormLabel(design.form),
              "3D aircraft model",
            ],
            additionalProperty: design.specs.map((spec) => ({
              "@type": "PropertyValue",
              name: spec.label,
              value: spec.value,
            })),
          },
          breadcrumbList(
            [
              { name: "Ostrich", path: "/" },
              { name: "Gallery", path: "/gallery" },
              { name: design.name, path: `/gallery/${design.id}` },
            ],
            siteUrl
          ),
        ],
      };
    }
  }

  if (normalized === "/gallery") {
    return {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: "3D Aircraft and Drone Design Gallery",
      description: meta.description,
      url: pageUrl,
      mainEntity: {
        "@type": "ItemList",
        itemListElement: GALLERY_DESIGNS.map((design, index) => ({
          "@type": "ListItem",
          position: index + 1,
          name: design.name,
          url: toAbsoluteUrl(`/gallery/${design.id}`, siteUrl),
        })),
      },
    };
  }

  return null;
}

/**
 * Render a route-specific static HTML document from the built `index.html`
 * template using `resolveRouteMetadata`.
 */
export function renderRouteHtml(
  templateHtml: string,
  routePath: string,
  siteUrl: string = DEFAULT_SITE_URL
): string {
  const normalizedSiteUrl = normalizeSiteUrl(siteUrl);
  const meta = resolveRouteMetadata(routePath, normalizedSiteUrl);

  let html = rewriteSiteOrigin(templateHtml, normalizedSiteUrl);

  html = upsertHeadTag(
    html,
    /<title>[\s\S]*?<\/title>/i,
    `<title>${escapeHtml(meta.title)}</title>`
  );

  html = upsertHeadTag(
    html,
    /<meta\b[^>]*\bname=["']description["'][^>]*>/i,
    `<meta name="description" content="${escapeHtml(meta.description)}" />`
  );

  html = upsertHeadTag(
    html,
    /<meta\b[^>]*\bname=["']robots["'][^>]*>/i,
    `<meta name="robots" content="${escapeHtml(meta.robots)}" />`
  );

  if (meta.canonical) {
    html = upsertHeadTag(
      html,
      /<link\b[^>]*\brel=["']canonical["'][^>]*>/i,
      `<link rel="canonical" href="${escapeHtml(meta.canonical)}" />`
    );
  } else {
    html = removeHeadTag(
      html,
      /[ \t]*<link\b[^>]*\brel=["']canonical["'][^>]*>\r?\n?/i
    );
  }

  html = upsertHeadTag(
    html,
    /<meta\b[^>]*\bproperty=["']og:title["'][^>]*>/i,
    `<meta property="og:title" content="${escapeHtml(meta.title)}" />`
  );

  html = upsertHeadTag(
    html,
    /<meta\b[^>]*\bproperty=["']og:description["'][^>]*>/i,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`
  );

  html = upsertHeadTag(
    html,
    /<meta\b[^>]*\bproperty=["']og:url["'][^>]*>/i,
    `<meta property="og:url" content="${escapeHtml(meta.canonical ?? `${normalizedSiteUrl}/`)}" />`
  );

  html = upsertHeadTag(
    html,
    /<meta\b[^>]*\bname=["']twitter:title["'][^>]*>/i,
    `<meta name="twitter:title" content="${escapeHtml(meta.title)}" />`
  );

  html = upsertHeadTag(
    html,
    /<meta\b[^>]*\bname=["']twitter:description["'][^>]*>/i,
    `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`
  );

  const normalizedRoute = normalizeRoutePath(routePath);
  const routeJsonLd = buildRouteJsonLd(normalizedRoute, meta, normalizedSiteUrl);
  const jsonLdPattern =
    /[ \t]*<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>\r?\n?/i;
  if (routeJsonLd) {
    html = upsertHeadTag(
      html,
      jsonLdPattern,
      `    <script type="application/ld+json">\n${serializeJsonLd(routeJsonLd)}\n    </script>\n`
    );
  } else if (normalizedRoute === "/404" || meta.robots.includes("noindex")) {
    html = removeHeadTag(html, jsonLdPattern);
  }

  const noscriptBlock = renderNoscriptBlock(
    routePath,
    meta.title,
    meta.description
  );
  if (/<noscript>[\s\S]*?<\/noscript>/i.test(html)) {
    html = html.replace(/<noscript>[\s\S]*?<\/noscript>/i, () => noscriptBlock);
  } else {
    html = html.replace(
      /<body\b[^>]*>/i,
      (match) => `${match}\n    ${noscriptBlock}`
    );
  }

  return html;
}

export interface EmitPrerenderedPagesOptions {
  outDir: string;
  sitemapPath: string;
  siteUrl?: string;
}

/**
 * Emit per-route static HTML files for every public HTML route in `sitemapPath`,
 * plus a root `404.html` with `noindex, nofollow` and no canonical link.
 */
export function emitPrerenderedPages({
  outDir,
  sitemapPath,
  siteUrl = DEFAULT_SITE_URL,
}: EmitPrerenderedPagesOptions): string[] {
  const indexPath = resolve(outDir, "index.html");
  if (!existsSync(indexPath)) return [];

  const templateHtml = readFileSync(indexPath, "utf8");
  const normalizedSiteUrl = normalizeSiteUrl(siteUrl);

  const routes = existsSync(sitemapPath)
    ? extractSitemapHtmlRoutes(readFileSync(sitemapPath, "utf8"))
    : ["/"];

  const emitted: string[] = [];

  for (const route of routes) {
    const target = routeToOutputPath(outDir, route);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(
      target,
      renderRouteHtml(templateHtml, route, normalizedSiteUrl),
      "utf8"
    );
    emitted.push(target);
  }

  const notFoundTarget = routeToOutputPath(outDir, "/404");
  mkdirSync(dirname(notFoundTarget), { recursive: true });
  writeFileSync(
    notFoundTarget,
    renderRouteHtml(templateHtml, "/404", normalizedSiteUrl),
    "utf8"
  );
  emitted.push(notFoundTarget);

  return emitted;
}
