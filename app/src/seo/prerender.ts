import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { resolveRouteMetadata } from "./metadata";
import {
  DEFAULT_SITE_URL,
  normalizeSiteUrl,
  rewriteSiteOrigin,
} from "./siteUrl";

const PUBLIC_NAV_LINKS: ReadonlyArray<{ href: string; label: string }> = [
  { href: "/", label: "Home" },
  { href: "/gallery", label: "3D aircraft and drone gallery" },
  { href: "/drones", label: "Drone design studies" },
  { href: "/projects/create", label: "Create an aircraft project" },
  { href: "/drones/create", label: "Create a drone study" },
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

function renderNoscriptBlock(
  routePath: string,
  title: string,
  description: string
): string {
  const heading = headingForRoute(routePath, title);
  const linksMarkup = PUBLIC_NAV_LINKS.map(
    ({ href, label }) =>
      `            <li><a href="${escapeHtml(href)}">${escapeHtml(label)}</a></li>`
  ).join("\n");

  const guidance =
    normalizeRoutePath(routePath) === "/404"
      ? "The page you requested does not exist. Use the links below to return to Ostrich."
      : "Enable JavaScript to run the interactive workspace.";

  return [
    "<noscript>",
    "      <main>",
    `        <h1>${escapeHtml(heading)}</h1>`,
    `        <p>${escapeHtml(description)}</p>`,
    `        <p>${escapeHtml(guidance)}</p>`,
    '        <nav aria-label="Public routes">',
    "          <ul>",
    linksMarkup,
    "          </ul>",
    "        </nav>",
    "      </main>",
    "    </noscript>",
  ].join("\n");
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

  const noscriptBlock = renderNoscriptBlock(
    routePath,
    meta.title,
    meta.description
  );
  if (/<noscript>[\s\S]*?<\/noscript>/i.test(html)) {
    html = html.replace(/<noscript>[\s\S]*?<\/noscript>/i, () => noscriptBlock);
  } else {
    html = html.replace(/<body\b[^>]*>/i, (match) => `${match}\n    ${noscriptBlock}`);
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
    writeFileSync(target, renderRouteHtml(templateHtml, route, normalizedSiteUrl), "utf8");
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
