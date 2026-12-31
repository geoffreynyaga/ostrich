/** Asserts named results against a reference, relative above one, else absolute. */
export function expectParity<T extends object>(
  actual: T,
  expected: Partial<Record<keyof T, number>>,
  tolerance = 1e-9
) {
  for (const [name, reference] of Object.entries(expected) as [
    keyof T & string,
    number,
  ][])
    expect(
      Math.abs(Number(actual[name]) - reference) /
        Math.max(1, Math.abs(reference)),
      name
    ).toBeLessThanOrEqual(tolerance);
}
