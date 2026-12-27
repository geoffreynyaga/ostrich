import { z } from "zod";

export const createProjectSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter a project name.")
    .max(80, "Keep the project name to 80 characters or fewer."),
  aircraftType: z.string().trim().min(1, "Select an aircraft category."),
});

const entry = (message: string, valid: (value: number) => boolean) =>
  z
    .string()
    .trim()
    .min(1, message)
    .refine((raw) => Number.isFinite(Number(raw)) && valid(Number(raw)), message);

export const missionSchema = z.object({
  range: entry("Enter a range greater than 0 km.", (km) => km > 0),
  altitude: entry("Enter an altitude of 0 ft or higher.", (ft) => ft >= 0),
  takeoffRun: entry("Enter a takeoff run greater than 0 ft.", (ft) => ft > 0),
  pax: entry(
    "Enter a whole number, 0 or more.",
    (n) => Number.isInteger(n) && n >= 0
  ),
  crew: entry(
    "Enter at least one crew member.",
    (n) => Number.isInteger(n) && n >= 1
  ),
  payloadLb: entry("Enter 0 lb or more.", (lb) => lb >= 0),
});

export type Mission = z.infer<typeof missionSchema>;

export type CreateProjectInput = z.infer<typeof createProjectSchema>;
