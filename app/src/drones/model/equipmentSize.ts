import { z } from "zod";
import { readText } from "./fields";
import type { Point } from "./mesh";
import type { Draft } from "./study";

export const dimensions = ["length", "width", "height"] as const;

/** Confirmed outside dimensions, separate from the catalogue drawing estimate. */
export const positiveMm = z.number().positive();
export function equipmentSize(draft: Draft, id: string): Point | null {
  const size = dimensions.map((dimension) => {
    const key = `equipment.${id}.${dimension}`;
    const reading = readText(draft.choices[key] ?? "", positiveMm);
    return reading.status === "ok" && !draft.provisional.includes(key)
      ? reading.value
      : null;
  });
  return size.includes(null) ? null : (size as Point);
}
