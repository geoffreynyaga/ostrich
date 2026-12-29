import type { ReactNode } from "react";

/** Distance out of each boom, and the heights of the tail, in drawing units. */
const OUT = 46;
const LOW = 70;
const HIGH = 24;

/** The right half of each tail from behind. The left half mirrors it. */
const TAILS: Record<string, ReactNode> = {
  body: <path d={`M0 58V${HIGH - 6}M0 58H${OUT}`} />,
  v: <path d={`M0 58L${OUT} ${HIGH}`} />,
  u: <path d={`M0 ${LOW}H${OUT}V${HIGH}`} />,
  "inverted-u": <path d={`M0 ${HIGH}H${OUT}V${LOW}`} />,
  "inverted-v": <path d={`M0 ${HIGH}L${OUT} ${LOW}`} />,
  leaning: <path d={`M16 ${HIGH + 8}L${OUT} ${LOW}`} />,
};

/** Each kind of tail from behind. The proportions are not a design. */
export function TailDrawing({ tail }: { tail: string }) {
  const booms = !["body", "v"].includes(tail);
  const half = (
    <>
      <path d={`M0 ${LOW - 2}L126 ${LOW - 6}V${LOW - 2}L0 ${LOW + 4}Z`} />
      {booms ? <circle cx={OUT} cy={LOW} r="4.5" /> : null}
      <g strokeWidth="4.5" strokeLinecap="round" fill="none">
        {TAILS[tail]}
      </g>
    </>
  );
  return (
    <svg
      viewBox="-135 6 270 88"
      aria-hidden="true"
      data-tail={tail}
      fill="#dcdad4"
      stroke="#14171a"
      strokeWidth="1.8"
      strokeLinejoin="round"
      className="mb-3 block h-auto w-full"
    >
      {half}
      <g transform="scale(-1 1)">{half}</g>
      <circle cy={LOW} r="14" fill="#fdfcfa" />
    </svg>
  );
}
