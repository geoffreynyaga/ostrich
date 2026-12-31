import { imports, moduleName, sourceFiles } from "../../testing/sourceImports";

const files = sourceFiles.map((path) => ({ path, imports: imports(path) }));

test("the drone workspace never reads general aviation state or pages", () => {
  const offenders = files
    .filter(({ path }) => path.startsWith("drones/"))
    .filter((file) =>
      file.imports.some((target) =>
        /^(containers|navigation|screens|domain\/(atoms|projects|stages|loops))/.test(
          target
        )
      )
    )
    .map(({ path }) => path);
  expect(offenders).toEqual([]);
});

test("only the shared router opens the drone workspace", () => {
  // The gallery may export the two published examples, but cannot open a
  // workspace or read a user's saved studies.
  const galleryImports: Record<string, string[]> = {
    "screens/gallery/Gallery.tsx": ["drones/ui/download"],
    "screens/gallery/GalleryDesignDetail.tsx": ["drones/ui/download"],
    "screens/gallery/galleryData.ts": [
      "drones/model/designs/tail-sitter-inspection.json",
      "drones/model/designs/vtol-survey.json",
      "drones/model/revisions",
      "drones/model/study",
    ],
  };
  const consumers = files
    .filter(
      ({ path }) => !path.startsWith("drones/") && !/\.test\.tsx?$/.test(path)
    )
    .filter(({ imports, path }) =>
      imports.some(
        (to) => to.startsWith("drones/") && !galleryImports[path]?.some((allowed) => moduleName(allowed) === to)
      )
    )
    .map(({ path }) => path);
  expect(consumers).toEqual(["screens/landingPage.tsx"]);
});
