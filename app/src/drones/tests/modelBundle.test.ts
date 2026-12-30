import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";

const ROOT = process.cwd();
const ENDINGS = ["", ".ts", ".tsx", ".js", ".jsx", "/index.ts", "/index.tsx", "/index.js"];

const fileFor = (from: string, path: string) =>
  ENDINGS.map((ending) => resolve(dirname(from), path + ending)).find(
    (file) => existsSync(file) && /\.[jt]sx?$/.test(file)
  );

const filesIn = (folder: string) =>
  readdirSync(folder, { recursive: true, encoding: "utf8" }).map(
    (file) => `${folder}/${file}`
  );

/** Imports that a file needs before it runs. Types and `import()` are not. */
const staticImports = (text: string) =>
  [
    ...text.matchAll(
      /^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']/gm
    ),
  ].map(([, path]) => path);

/** Every file and package that loads along with `entry`. */
function loadedWith(entry: string) {
  const seen = new Set<string>();
  const queue = [resolve(ROOT, entry)];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    if (!file.startsWith(ROOT)) continue;
    for (const path of staticImports(readFileSync(file, "utf8"))) {
      const local = path.startsWith(".") && fileFor(file, path);
      if (local) queue.push(local);
      else if (!path.startsWith(".")) seen.add(path);
    }
  }
  return [...seen].map((file) =>
    file.startsWith(ROOT) ? relative(ROOT, file) : file
  );
}

const ON_DEMAND = [
  "src/drones/library/packFile.ts",
  "src/drones/library/modelLibrary.ts",
  "three/examples/jsm/loaders/GLTFLoader.js",
];

test("the pack reader and the glTF loader wait until detailed models are on", () => {
  for (const entry of [
    "src/index.tsx",
    "src/drones/DroneWorkspace.tsx",
    "src/drones/screens/EquipmentStep.tsx",
    "src/drones/ui/AircraftScene.tsx",
  ]) {
    const loaded = loadedWith(entry);
    expect(loaded.length).toBeGreaterThan(20);
    for (const file of ON_DEMAND) expect(loaded, entry).not.toContain(file);
  }
  // Shows that the walk would find them.
  expect(loadedWith("src/drones/library/modelLibrary.ts")).toContain("three");
});

test("the app neither imports the generators nor ships a model", () => {
  const sources = filesIn("src").filter(
    (file) => /\.tsx?$/.test(file) && !file.includes("/tests/")
  );
  for (const file of sources)
    expect(readFileSync(file, "utf8"), file).not.toMatch(/from\s+["'][^"']*model-pack\//);
  const models = [...filesIn("public"), ...filesIn("src")].filter((file) =>
    /\.(glb|gltf|zip)$/.test(file)
  );
  expect(models).toEqual([]);
});
