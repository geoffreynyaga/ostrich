import { existsSync, readFileSync } from "node:fs";
import { DEFAULT_SITE_URL } from "./siteUrl";

// Matches both Lighthouse 13.6 and ARD v0.91 URN patterns:
// urn:air:<publisher>:<name>[:<kind>]
const URN_REGEX =
  /^urn:air:([a-zA-Z0-9.-]+):([a-zA-Z0-9._-]+)(?::([a-zA-Z0-9._-]+))?$/;

const ALLOWED_MEDIA_TYPES = new Set([
  "application/agent-skills+md",
  "application/agent-skills+json",
  "application/mcp-server-card+json",
  "application/a2a-agent-card+json",
  "application/agent-card+json",
  "application/json",
]);

interface ArdEntry {
  identifier: string;
  displayName: string;
  type: string;
  url?: string;
  data?: unknown;
  description?: string;
  representativeQueries?: string[];
  tags?: string[];
}

interface ArdManifest {
  specVersion?: string;
  host?: {
    displayName?: string;
    documentationUrl?: string;
    logoUrl?: string;
  };
  entries: ArdEntry[];
}

test("the agent manifest is valid, linked from the page and served as JSON", () => {
  const manifest = JSON.parse(readFileSync("public/.well-known/ard.json", "utf8")) as ArdManifest;

  expect(typeof manifest.specVersion).toBe("string");
  expect(manifest.specVersion?.length).toBeGreaterThan(0);
  expect(typeof manifest.host?.displayName).toBe("string");
  expect(Array.isArray(manifest.entries)).toBe(true);
  expect(manifest.entries.length).toBeGreaterThan(0);

  const expectedHost = new URL(DEFAULT_SITE_URL).hostname;
  const seenIds = new Set<string>();

  for (const entry of manifest.entries) {
    const match = URN_REGEX.exec(entry.identifier);
    expect(match).not.toBeNull();
    expect(match?.[1]).toBe(expectedHost);
    expect(seenIds.has(entry.identifier)).toBe(false);
    seenIds.add(entry.identifier);

    expect(typeof entry.displayName).toBe("string");
    expect(entry.displayName.length).toBeGreaterThan(0);
    expect(ALLOWED_MEDIA_TYPES.has(entry.type)).toBe(true);

    // ARD requires strictly one of `url` or `data`.
    expect(Boolean(entry.url) !== ("data" in entry)).toBe(true);
    if (entry.url) {
      expect(entry.url.startsWith(DEFAULT_SITE_URL)).toBe(true);
      expect(existsSync(`public${new URL(entry.url).pathname}`)).toBe(true);
    }

    // Lighthouse warns when representativeQueries is missing or outside 2..5 items.
    expect(Array.isArray(entry.representativeQueries)).toBe(true);
    expect(entry.representativeQueries!.length).toBeGreaterThanOrEqual(2);
    expect(entry.representativeQueries!.length).toBeLessThanOrEqual(5);
    for (const query of entry.representativeQueries!) {
      expect(typeof query).toBe("string");
      expect(query.trim().length).toBeGreaterThan(0);
    }
  }

  for (const url of [manifest.host?.documentationUrl, manifest.host?.logoUrl]) {
    if (!url) continue;
    expect(url.startsWith(DEFAULT_SITE_URL)).toBe(true);
    expect(existsSync(`public${new URL(url).pathname}`)).toBe(true);
  }

  const page = new DOMParser().parseFromString(
    readFileSync("index.html", "utf8"),
    "text/html"
  );
  expect(page.querySelector('link[rel="ard"]')?.getAttribute("href")).toBe(
    "/.well-known/ard.json"
  );
  const blocks = readFileSync("public/_headers", "utf8").split(/\n(?=\/)/);
  for (const path of ["/.well-known/ard.json", "/.well-known/ai-catalog.json"])
    expect(
      blocks.find((block) => block.split("\n")[0].trim() === path)
    ).toMatch(/^\s+Content-Type: application\/json/m);
});
