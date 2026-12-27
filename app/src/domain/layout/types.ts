export type Finish = "aluminium" | "carbon";
export interface Field {
  id: string;
  label: string;
  unit: string;
  value: string;
  hint: string;
  error?: string;
  /** A starting value that is drawn but still waits to be confirmed. */
  estimate?: boolean;
  /** The rule behind the starting value. */
  basis?: string;
  /** Source of the starting value. */
  cite?: string;
  /** Drops the typed value and goes back to the starting one. */
  restore?: () => void;
  set: (raw: string) => void;
}
export interface Section {
  id: string;
  label: string;
  ready: boolean;
  missing: {
    /** Path of the sheet that owns it, relative to the project. */
    path: string;
    label: string;
    /** The part is drawn with a stand-in until this is confirmed. */
    estimated?: boolean;
    /** Keeps the stand-in as the design's value. */
    confirm?: () => void;
  }[];
  facts: { label: string; value: string; hint?: string }[];
  notes: string[];
  fields: Field[];
  actions?: { label: string; run: () => void }[];
  /** Saved values that fit the design worse than their estimates. */
  stale?: {
    values: { label: string; saved: string; estimate: string }[];
    restore: () => void;
  };
}
