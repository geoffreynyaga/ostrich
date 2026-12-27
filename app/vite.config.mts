import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { configDefaults, defineConfig } from "vitest/config";

const DEFAULT_SITE_URL = "https://ostrich.geoffreynyaga.com";
const DEFAULT_SITE_HOST = new URL(DEFAULT_SITE_URL).hostname;
const ARD_MANIFEST_PATH = ".well-known/ard.json";
const AI_CATALOG_MANIFEST_PATH = ".well-known/ai-catalog.json";
const STATIC_SEO_FILES = [
  "robots.txt",
  "sitemap.xml",
  "llms.txt",
  ARD_MANIFEST_PATH,
];

function normalizeSiteUrl(raw?: string): string {
  const trimmed = raw?.trim();
  if (!trimmed) return DEFAULT_SITE_URL;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return DEFAULT_SITE_URL;
    }
    const basePath = parsed.pathname.replace(/\/+$/, "");
    return `${parsed.origin}${basePath}`;
  } catch {
    return DEFAULT_SITE_URL;
  }
}

function rewriteSiteOrigin(content: string, siteUrl: string): string {
  if (siteUrl === DEFAULT_SITE_URL) return content;
  return content.split(DEFAULT_SITE_URL).join(siteUrl);
}

function rewriteArdPublisher(content: string, siteUrl: string): string {
  const targetHost = new URL(siteUrl).hostname;
  if (targetHost === DEFAULT_SITE_HOST) return content;
  return content
    .split(`urn:air:${DEFAULT_SITE_HOST}:`)
    .join(`urn:air:${targetHost}:`);
}

function seoSiteUrlPlugin(siteUrl: string): Plugin {
  const normalized = normalizeSiteUrl(siteUrl);
  return {
    name: "ostrich-seo-site-url",
    transformIndexHtml(html) {
      return rewriteSiteOrigin(html, normalized);
    },
    writeBundle(options) {
      const outDir = options.dir ?? resolve(process.cwd(), "build");
      if (normalized !== DEFAULT_SITE_URL) {
        for (const file of STATIC_SEO_FILES) {
          const target = resolve(outDir, file);
          if (!existsSync(target)) continue;
          const current = readFileSync(target, "utf8");
          const rewritten =
            file === ARD_MANIFEST_PATH
              ? rewriteArdPublisher(rewriteSiteOrigin(current, normalized), normalized)
              : rewriteSiteOrigin(current, normalized);
          writeFileSync(target, rewritten, "utf8");
        }
      }
      // ARD §5.1 consumers check both /.well-known/ard.json and /.well-known/ai-catalog.json;
      // emit the same manifest at both paths so neither falls through to index.html.
      const ardSource = resolve(outDir, ARD_MANIFEST_PATH);
      if (existsSync(ardSource)) {
        writeFileSync(
          resolve(outDir, AI_CATALOG_MANIFEST_PATH),
          readFileSync(ardSource, "utf8"),
          "utf8"
        );
      }
    },
  };
}

const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));
const siteUrl = normalizeSiteUrl(process.env.VITE_SITE_URL);

const proofs = "**/*.proof.test.{ts,tsx}";
const properties = "**/*.pbt.test.{ts,tsx}";
const benchmark = "src/drones/tests/benchmark/**/*.test.ts";

export default defineConfig({
  // Relative asset paths, so the bundle also resolves when it is not served
  // from a domain root.
  base: "./",
  plugins: [react(), seoSiteUrlPlugin(siteUrl)],
  server: {
    // tauri.conf.json names this port as devUrl.
    port: 3000,
    strictPort: true,
    // OstrichBrand.tsx imports brand/ostrich-header.svg from the repo root.
    fs: {
      allow: [REPO_ROOT],
    },
  },
  build: {
    // tauri.conf.json names this directory as frontendDist.
    outDir: "build",
  },
  test: {
    globals: true,
    projects: [
      {
        extends: true,
        test: {
          name: "app",
          environment: "jsdom",
          setupFiles: "./src/setupTests.js",
          // Page tests that take 1 s locally can pass the 5 s default on slow CI machines.
          testTimeout: 15_000,
          exclude: [...configDefaults.exclude, proofs, properties, benchmark],
        },
      },
      { extends: true, test: { name: "proofs", include: [proofs] } },
      { extends: true, test: { name: "pbt", include: [properties] } },
      { extends: true, test: { name: "benchmark", include: [benchmark] } },
    ],
    css: true,
  },
});
