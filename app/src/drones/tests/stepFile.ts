/** Reads a STEP file by its entity references, in whatever order they come. */
export function readStep(step: string) {
  const entities = new Map(
    step
      .split("\n")
      .filter((line) => line.startsWith("#"))
      .map((line) => line.split(" = ") as [string, string])
  );
  const refs = (text: string) => text.match(/#\d+/g) ?? [];
  /** The entity of that type and name with all it refers to. */
  const under = (type: string, name: string) => {
    const start = [...entities].find(([, text]) =>
      text.startsWith(`${type}('${name}'`)
    );
    if (!start) throw Error(`No ${type} named ${name}.`);
    const seen = new Set([start[0]]);
    for (const id of seen) for (const ref of refs(entities.get(id)!)) seen.add(ref);
    return [...seen].map((id) => entities.get(id)!);
  };
  const numbers = (text: string) =>
    (text.match(/-?\d+(\.\d*)?(E[+-]?\d+)?(?=[,)])/g) ?? []).map(Number);
  return {
    entities,
    refs,
    /** Every point of a named solid, in mm. */
    pointsOf: (solid: string) =>
      under("MANIFOLD_SOLID_BREP", solid)
        .filter((text) => text.startsWith("CARTESIAN_POINT"))
        .map((text) => numbers(text) as [number, number, number]),
    /** The different radii of its round surfaces, in mm. */
    radiiOf: (solid: string) => [
      ...new Set(
        under("MANIFOLD_SOLID_BREP", solid)
          .filter((text) => text.startsWith("CYLINDRICAL_SURFACE"))
          .map((text) => numbers(text).at(-1)!)
      ),
    ],
    solids: [...entities.values()].flatMap(
      (text) => /^MANIFOLD_SOLID_BREP\('([^']*)'/.exec(text)?.[1] ?? []
    ),
  };
}

/** Smallest and largest of each coordinate. */
export const boundsOf = (points: number[][]) => ({
  min: points[0].map((_, i) => Math.min(...points.map((p) => p[i]))),
  max: points[0].map((_, i) => Math.max(...points.map((p) => p[i]))),
});
