import { z } from "zod";

export const PACK_FORMAT = "ostrich-models";
export const PACK_VERSION = 1;
export const MANIFEST_FILE = "manifest.json";

const positive = z.number().finite().positive();

const entrySchema = z.object({
  /** Never changes for a product. */
  id: z.string().min(1),
  /** Goes up when the model of the same product changes. */
  revision: z.number().int().positive(),
  category: z.enum([
    "engine",
    "motor",
    "propeller",
    "autopilot",
    "servo",
    "battery",
  ]),
  name: z.string(),
  maker: z.string(),
  /** A bare board, a processor module, or a unit in a case. */
  form: z.enum(["board", "module", "enclosed"]).optional(),
  /** Path in the pack. Propellers of one shape share a file. */
  file: z.string().regex(/^[\w-]+\/[\w-]+\.glb$/),
  /** Length, width and height as the app fits the part. Null for a propeller. */
  sizeMm: z.tuple([positive, positive, positive]).nullable(),
  diameterMm: positive.optional(),
  massG: positive.nullable(),
  sources: z.array(z.string()),
  /** What the model leaves out or only approximates. */
  notes: z.array(z.string()),
  specs: z.record(
    z.string(),
    z.union([z.string(), z.number()]).nullable()
  ),
});

export const manifestSchema = z.object({
  format: z.literal(PACK_FORMAT),
  version: z.literal(PACK_VERSION),
  models: z.array(entrySchema),
});

export type ModelEntry = z.infer<typeof entrySchema>;
export type PackManifest = z.infer<typeof manifestSchema>;
