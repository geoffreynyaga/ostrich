import { z } from "zod";

import type { Draft } from "./study";

export const coordinate = z.number().finite();

interface FieldBase {
  id: string;
  label: string;
  /** The step that owns this field, as a path under the study. */
  step: string;
  /** What the quantity is, in terms that need no other document. */
  hint: string;
}

export interface ChoiceOption {
  value: string;
  label: string;
  note: string;
}

export interface ChoiceField extends FieldBase {
  kind: "choice";
  options: readonly ChoiceOption[];
  /** What a study saved before this choice existed was drawn as. */
  fallback?: string;
}

/** The least and most a source recommends, in the unit of the field. */
export type Range = readonly [least: number, most: number];

export interface NumberField extends FieldBase {
  kind: "number";
  unit: string;
  /** Hard physical limits only. Typical ranges are advice, not limits. */
  schema: z.ZodType<number, number>;
  /** Advice on usual values, from the source in `cite`. Never a limit. */
  typical?: string;
  cite?: string;
  /**
   * The range in `cite`, when it gives a least and a most value. The entry is
   * then a slider between them that begins in the middle.
   */
  range?: Range | ((draft: Draft) => Range);
  /** A published value from `cite` to begin with, ahead of the middle of `range`. */
  start?: string;
  /** Blank is an answer, meaning no limit. */
  optional?: boolean;
}

/** The cross-sections of the body, kept as one entry. */
export interface SectionsField extends FieldBase {
  kind: "sections";
}

/** The shape of the wing section, by name. */
export interface AirfoilField extends FieldBase {
  kind: "airfoil";
}

export type FieldSpec =
  | ChoiceField
  | NumberField
  | SectionsField
  | AirfoilField;

export type Reading =
  | { status: "ok"; value: number }
  | { status: "missing" | "provisional" | "invalid"; message: string };

/** Checks typed text. Blank is missing, never zero. */
export function readText(
  text: string,
  schema: z.ZodType<number, number>
): Reading {
  const trimmed = text.trim();
  if (trimmed === "") return { status: "missing", message: "Enter a value." };
  const parsed = z.coerce
    .number("Enter a number.")
    .refine(Number.isFinite, "Enter a number.")
    .pipe(schema)
    .safeParse(trimmed);
  return parsed.success
    ? { status: "ok", value: parsed.data }
    : { status: "invalid", message: parsed.error.issues[0].message };
}

/** A number the rest of the study may rely on, or why there is none. */
export function readNumber(draft: Draft, field: NumberField): Reading {
  const reading = readText(draft.choices[field.id] ?? "", field.schema);
  if (reading.status === "ok" && draft.provisional.includes(field.id))
    return { status: "provisional", message: "Confirm or replace this value." };
  return reading;
}

/** Plain decimal text, so a converted value stays editable. */
export const toText = (value: number, decimals = 4): string =>
  String(Number(value.toFixed(decimals)));

export const rangeOf = (field: NumberField, draft: Draft): Range | undefined =>
  typeof field.range === "function" ? field.range(draft) : field.range;

/** Halfway between the ends of a range, without rounding noise. */
export const middleOf = ([least, most]: Range): number =>
  Number(((least + most) / 2).toPrecision(6));

/** What an entry begins at until somebody makes it, and why. */
export function usualOf(
  field: NumberField,
  draft: Draft
): { value: number; basis: string } | null {
  const cite = field.cite ?? "";
  if (field.start !== undefined)
    return { value: Number(field.start), basis: cite };
  const range = rangeOf(field, draft);
  if (!range) return null;
  return {
    value: middleOf(range),
    basis: `Middle of ${range[0]} to ${range[1]}, ${cite}`,
  };
}

/** The entry when it can be relied on, otherwise what the field begins at. */
export function numberOrUsual(draft: Draft, field: NumberField): number {
  const reading = readNumber(draft, field);
  if (reading.status === "ok") return reading.value;
  const usual = usualOf(field, draft);
  if (!usual) throw new Error(`${field.id} has no value to begin with.`);
  return usual.value;
}

/** The confirmed option for `field`, or null when there is none to rely on. */
export function readChoice(draft: Draft, field: ChoiceField): string | null {
  const value = draft.choices[field.id] ?? field.fallback;
  if (value === undefined || draft.provisional.includes(field.id)) return null;
  return field.options.some((option) => option.value === value) ? value : null;
}

export function optionLabel(field: ChoiceField, value: string | null): string {
  const option = field.options.find((item) => item.value === value);
  return option?.label ?? "Not chosen";
}

export const isLocked = (draft: Draft, id: string): boolean =>
  draft.locked.includes(id);

export const toggleLock = (draft: Draft, id: string): Draft => ({
  ...draft,
  locked: isLocked(draft, id)
    ? draft.locked.filter((item) => item !== id)
    : [...draft.locked, id],
});

/** Writes entries. Whatever a person enters is no longer provisional. */
export function writeChoices(
  draft: Draft,
  changes: Record<string, string>
): Draft {
  return {
    ...draft,
    choices: { ...draft.choices, ...changes },
    provisional: draft.provisional.filter((id) => !(id in changes)),
  };
}

/** Takes an entry out, so its estimate stands in for it again. */
export function clearChoice(draft: Draft, id: string): Draft {
  const { [id]: _, ...choices } = draft.choices;
  return { ...draft, choices };
}
