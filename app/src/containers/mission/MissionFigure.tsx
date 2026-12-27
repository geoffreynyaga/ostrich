import { DragPart, Grip, useHeldScale } from "../../components/chart/DragPart";

const GROUND = 292;
const TOP = 44;
const START = 60;
/** Room for the takeoff run, before the scale changes to kilometres. */
const RUNWAY = 270;
const ROUTE = 780;
const INK = "#14171a";

const whole = (value: number) => Math.round(value).toLocaleString("en-US");

function Length({ to, y, text }: { to: number; y: number; text: string }) {
  return (
    <g pointerEvents="none">
      <path
        d={`M${START} ${y}H${to}M${START} ${y - 6}v12M${to} ${y - 6}v12`}
        stroke={INK}
        strokeWidth="1.6"
      />
      <text
        x={(START + to) / 2}
        y={y + 5}
        textAnchor="middle"
        fontWeight="600"
        stroke="#d9dfd0"
        strokeWidth="10"
        paintOrder="stroke"
      >
        {text}
      </text>
    </g>
  );
}

/** One flight from the side. Each quantity has a scale of its own. */
export function MissionFigure({
  rangeKm,
  altitudeFt,
  runway,
  onRange,
  onAltitude,
}: {
  rangeKm: number;
  altitudeFt: number;
  runway?: { runFt: number; obstacleFt: number; onRun: (feet: number) => void };
  onRange: (km: number) => void;
  onAltitude: (feet: number) => void;
}) {
  const route = useHeldScale((rangeKm * 4) / 3);
  const height = useHeldScale(Math.max(1000, (altitudeFt * 4) / 3));
  const run = useHeldScale(((runway?.runFt ?? 1) * 4) / 3);
  const site = START + (ROUTE * rangeKm) / route.scale;
  const cruise = GROUND - ((GROUND - TOP) * altitudeFt) / height.scale;
  const liftoff = runway ? START + (RUNWAY * runway.runFt) / run.scale : 150;
  const obstacle = START + RUNWAY + 24;
  const screen = runway ? runway.obstacleFt * 0.8 : 0;
  const level = Math.min(obstacle + 90, site - 40);
  const plane = (level + Math.max(level, site - 90)) / 2;

  return (
    <svg
      viewBox="0 0 900 400"
      role="group"
      aria-label="The mission from the side. Drag the parts to change it."
      className="block w-full select-none rounded-lg"
      fill={INK}
      fontSize="17"
    >
      <rect width="900" height="400" fill="#e8eef0" />
      <path
        d="M0 292V236Q120 176 250 232T520 214T760 226T900 196V292Z"
        fill="#d3ddd6"
      />
      <rect y={GROUND} width="900" height={400 - GROUND} fill="#d9dfd0" />
      <rect
        x={START - 24}
        y={GROUND - 1}
        width={RUNWAY + 24}
        height="7"
        fill="#5c6166"
      />
      <path
        d={`M${START} ${GROUND - 4}H${liftoff}C${liftoff + 90} ${GROUND - 8} ${level - 90} ${cruise} ${level} ${cruise}H${Math.max(level, site - 90)}Q${site - 30} ${cruise} ${site} ${GROUND - 4}`}
        fill="none"
        stroke={INK}
        strokeWidth="2"
        strokeDasharray="6 6"
      />
      {runway ? (
        <>
          <g pointerEvents="none">
            <path
              d={`M${obstacle} ${GROUND}V${GROUND - screen}M${obstacle - 7} ${GROUND - screen}h14`}
              stroke="#17543f"
              strokeWidth="4"
            />
            <text x={obstacle + 12} y={GROUND - 8} fontSize="15" fill="#17543f">
              {runway.obstacleFt} ft obstacle
            </text>
          </g>
          <Length
            to={liftoff}
            y={GROUND + 34}
            text={`${whole(runway.runFt)} ft`}
          />
          <DragPart
            label="Takeoff run on the drawing"
            text={`${whole(runway.runFt)} ft`}
            value={runway.runFt}
            max={run.scale}
            step={50}
            valueAt={({ x }) => ((x - START) * run.scale) / RUNWAY}
            onChange={runway.onRun}
            onHold={run.onHold}
          >
            <Grip x={liftoff} y={GROUND} />
          </DragPart>
        </>
      ) : null}
      <Length to={site} y={GROUND + 76} text={`${whole(rangeKm)} km`} />
      <DragPart
        label="Range on the drawing"
        text={`${whole(rangeKm)} km`}
        value={rangeKm}
        max={route.scale}
        valueAt={({ x }) => ((x - START) * route.scale) / ROUTE}
        onChange={onRange}
        onHold={route.onHold}
      >
        <g transform={`translate(${site} ${GROUND})`}>
          <circle cy="-20" r="32" fill="transparent" />
          <path
            d="M0 0C-5 -8 -18 -21 -18 -33A18 18 0 0 1 18 -33C18 -21 5 -8 0 0Z"
            stroke="#fff"
            strokeWidth="2.5"
          />
          <circle cy="-33" r="6" fill="#fff" />
        </g>
      </DragPart>
      <DragPart
        label="Cruise altitude on the drawing"
        text={`${whole(altitudeFt)} ft`}
        value={altitudeFt}
        min={0}
        max={height.scale}
        step={500}
        valueAt={({ y }) =>
          ((GROUND - y) * height.scale) / (GROUND - TOP)
        }
        onChange={onAltitude}
        onHold={height.onHold}
      >
        <g transform={`translate(${plane} ${cruise})`}>
          <rect x="-70" y="-46" width="140" height="72" fill="transparent" />
          <g
            transform="scale(.62)"
            stroke={INK}
            strokeWidth="2.4"
            strokeLinejoin="round"
          >
            <path
              d="M-76 -26L-60 -25L-40 -7L27 -10Q66 -10 80 1Q74 12 24 12L-66 4Z"
              fill="#fdfcfa"
            />
            <path d="M-27 2L43 0L-13 22L-51 17Z" fill="#dcdad4" />
          </g>
          <text
            y="-26"
            textAnchor="middle"
            fontWeight="600"
            stroke="#e8eef0"
            strokeWidth="5"
            paintOrder="stroke"
          >
            {whole(altitudeFt)} ft
          </text>
        </g>
      </DragPart>
    </svg>
  );
}
