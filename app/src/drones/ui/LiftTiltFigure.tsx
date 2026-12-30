const AIRFRAME = "#8a8f96";
const CUTOUT = "#fdfcfa";
const LIFT = "#2A9DB0";
const OTHER = "#dcdad4";

/** Far more than the real angle, so the direction can be seen. */
const DRAWN_DEG = 18;

/** Which way the lift motors lean and push, on the aircraft seen head-on. */
export function LiftTiltFigure({ inward }: { inward: boolean }) {
  const lean = inward ? DRAWN_DEG : -DRAWN_DEG;
  return (
    <div className="lift-figure px-5 pb-2">
      <svg
        viewBox="-136 -76 272 116"
        role="img"
        aria-label={`Front view. The lift motors lean ${
          inward ? "inward, towards" : "outward, away from"
        } the fuselage, so their thrust points up and ${inward ? "in" : "out"}.`}
        className="mx-auto block h-auto w-full max-w-[220px]"
      >
        <g fill={AIRFRAME}>
          <rect x="-132" y="-6" width="264" height="4.5" rx="2.25" />
          <path d="M-2.5 -8L-1.5 -44Q0 -46 1.5 -44L2.5 -8Z" />
          <rect x="-15" y="-11" width="30" height="33" rx="12" />
          <circle cy="26" r="8.5" />
        </g>
        <circle cy="27" r="4.5" fill={CUTOUT} />
        <circle cy="27" r="2" fill={AIRFRAME} />
        {[-1, 1].map((side) => (
          <g key={side} transform={`translate(${side * 68} -2)`}>
            <g
              className="lift-lean"
              style={{ transform: `rotate(${side * lean}deg)` }}
              stroke={OTHER}
            >
              <path d="M0 -8V-22" strokeWidth="11" />
              <path d="M-38 -25H38" strokeWidth="4" strokeLinecap="round" />
            </g>
            <g
              className="lift-lean"
              style={{ transform: `rotate(${-side * lean}deg)` }}
              fill="none"
              stroke={LIFT}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M0 -8V-22" strokeWidth="11" strokeLinecap="butt" />
              <path d="M-38 -25H38" strokeWidth="4" opacity=".25" />
              <path className="motor-push" d="M-38 -25H38" strokeWidth="4" />
              <path
                className="lift-thrust"
                strokeWidth="3"
                d="M0 -36V-60M-7 -53L0 -60L7 -53"
              />
            </g>
            <circle r="7.5" fill={AIRFRAME} />
            <path
              d="M0 0V38"
              stroke={AIRFRAME}
              strokeWidth="3"
              strokeLinecap="round"
            />
          </g>
        ))}
      </svg>
      <p className="m-0 mt-1 text-center text-small text-ink-muted">
        Front view, angle exaggerated
      </p>
    </div>
  );
}
