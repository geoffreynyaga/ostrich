/** Two lift motors on a boom from the side, on top of it or under it. */
export function LiftSideDrawing({ side }: { side: string }) {
  return (
    <svg
      viewBox="-135 -34 270 68"
      aria-hidden="true"
      data-lift-side={side}
      stroke="#14171a"
      strokeWidth="1.8"
      strokeLinejoin="round"
      className="mb-3 block h-auto w-full"
    >
      <path d="M-24 -5Q-14 -11 26 -3L-24 -1Z" fill="#dcdad4" />
      <rect x="-92" y="-3" width="184" height="6" rx="3" fill="#fdfcfa" />
      <g transform={side === "below" ? "scale(1 -1)" : undefined}>
        {[-78, 78].map((x) => (
          <g key={x}>
            <rect x={x - 7} y="-15" width="14" height="12" fill="#14171a" />
            <path
              d={`M${x - 36} -19H${x + 36}`}
              stroke="#2A9DB0"
              strokeWidth="4"
              strokeLinecap="round"
            />
          </g>
        ))}
      </g>
    </svg>
  );
}
