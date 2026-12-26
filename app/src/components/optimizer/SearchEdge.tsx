export interface SearchedRange {
  label: string;
  value: number;
  low: number;
  high: number;
  /** Set when that end is a real limit, not just where the search stopped. */
  realLimit?: "low" | "high";
}

/** Share of a range, at either end, that counts as its edge. */
const EDGE = 0.05;

/** Names the quantities a design has pushed as far as the search allowed. */
export function SearchEdge({ ranges }: { ranges: SearchedRange[] }) {
  const edges = ranges.filter(({ value, low, high, realLimit }) => {
    const margin = EDGE * (high - low);
    return (
      (realLimit !== "low" && value <= low + margin) ||
      (realLimit !== "high" && value >= high - margin)
    );
  });
  if (edges.length === 0) return null;
  return (
    <p className="m-0 text-copy text-ink-body">
      At the edge of the search:{" "}
      {edges.map(({ label }) => label.toLowerCase()).join(", ")}.
    </p>
  );
}
