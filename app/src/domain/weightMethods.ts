export const WEIGHT_METHODS = [
  "Raymer",
  "Gudmundsson",
  "Roskam",
  "Sadraey",
] as const;

/** The author whose fuel fractions a takeoff weight is worked out with. */
export type MethodName = (typeof WEIGHT_METHODS)[number];

/** The method Takeoff weight promotes until the reader picks another. */
export const DEFAULT_METHOD: MethodName = "Raymer";

export const isMethodName = (value: unknown): value is MethodName =>
  WEIGHT_METHODS.some((name) => name === value);
