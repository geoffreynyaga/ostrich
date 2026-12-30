import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MANIFEST_FILE } from "../src/drones/library/manifest";
import { coverage } from "./coverage";
import { writeGlb } from "./glb";
import { manifestOf, products } from "./pack";
import type { Propeller } from "./propellers";
import { writeZip } from "./zip";

/** Builds the pack: `bun model-pack/build.ts [--propellers file] [--out file]` */
const here = dirname(fileURLToPath(import.meta.url));
const option = (name: string) => {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? undefined : process.argv[at + 1];
};
const given = option("propellers");
const databank = given ?? resolve(here, "../src/data/propellers.json");
const listed: Propeller[] =
  given || existsSync(databank)
    ? JSON.parse(readFileSync(databank, "utf8")).propellers
    : [];
const out = resolve(option("out") ?? resolve(here, "dist/ostrich-models.zip"));

const { made, missing } = products(listed);
const files = new Map(made.map((row) => [row.file, row.make]));
const zip = writeZip([
  {
    name: MANIFEST_FILE,
    data: new TextEncoder().encode(JSON.stringify(manifestOf(made))),
  },
  ...[...files].map(([name, make]) => ({ name, data: writeGlb(make()) })),
]);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, zip);
writeFileSync(resolve(here, "coverage.md"), coverage(made, missing));
process.stdout.write(
  `${out}: ${made.length} products in ${files.size} files, ${(zip.length / 1e6).toFixed(1)} MB\n`
);
