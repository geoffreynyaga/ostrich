import { useMemo } from "react";
import {
  airfoilCoordinatesAtThickness,
  type AirfoilSection,
} from "../../domain/airfoil";

const WIDTH = 620;
const HEIGHT = 210;
const LEFT = 44;
const CHORD_PX = 532;
const MID_Y = 118;

const toX = (x: number) => LEFT + x * CHORD_PX;
const toY = (z: number) => MID_Y - z * CHORD_PX;

function scaledOutline(
  section: AirfoilSection,
  thickness: number
): [number, number][] {
  const { upperX, upperY, lowerX, lowerY } = airfoilCoordinatesAtThickness(
    section,
    thickness
  );
  const side = (xs: number[], ys: number[]): [number, number][] =>
    xs.map((x, i) => [x, ys[i]]);
  return [
    ...side(upperX, upperY),
    ...side(lowerX, lowerY).slice(1, -1).reverse(),
  ];
}

const pathOf = (points: [number, number][]) =>
  points
    .map(
      ([x, z], i) =>
        `${i === 0 ? "M" : "L"}${toX(x).toFixed(1)},${toY(z).toFixed(1)}`
    )
    .join(" ");

interface AirfoilProfileSvgProps {
  section: AirfoilSection;
  /** Thickness-to-chord ratio actually drawn on the wing; defaults to the airfoil's own thickness. */
  wingThickness?: number | null;
  /** Optional second section overlaid for direct shape comparison. */
  compareSection?: AirfoilSection | null;
}

/** True-proportion airfoil profile with chord line, camber line, and thickness callout. */
export function AirfoilProfileSvg({
  section,
  wingThickness,
  compareSection,
}: AirfoilProfileSvgProps) {
  const drawnThickness = wingThickness ?? section.thicknessToChord;
  const scaled = Math.abs(drawnThickness - section.thicknessToChord) > 0.002;

  const { outlinePath, ownPath, camberPath, comparePath, thicknessLine } =
    useMemo(() => {
      const mainPts = scaledOutline(section, drawnThickness);
      const ownPts = scaled
        ? scaledOutline(section, section.thicknessToChord)
        : null;
      const camberPts: [number, number][] = section.coordinates.camberX.map(
        (x, i) => [x, section.coordinates.camberY[i]]
      );
      const comparePts = compareSection
        ? scaledOutline(compareSection, compareSection.thicknessToChord)
        : null;

      // Vertical bracket at maximum thickness station.
      const xc = section.maxThicknessPosition;
      const idx = section.coordinates.camberX.reduce(
        (best, x, i, arr) =>
          Math.abs(x - xc) < Math.abs(arr[best] - xc) ? i : best,
        0
      );
      const scale = drawnThickness / section.thicknessToChord;
      const cY = section.coordinates.camberY[idx];
      const topZ = cY + (section.coordinates.upperY[idx] - cY) * scale;
      const botZ = cY + (section.coordinates.lowerY[idx] - cY) * scale;

      return {
        outlinePath: `${pathOf(mainPts)} Z`,
        ownPath: ownPts ? `${pathOf(ownPts)} Z` : null,
        camberPath: pathOf(camberPts),
        comparePath: comparePts ? `${pathOf(comparePts)} Z` : null,
        thicknessLine: { x: toX(xc), yTop: toY(topZ), yBot: toY(botZ) },
      };
    }, [section, drawnThickness, scaled, compareSection]);

  const quarterX = toX(0.25);

  return (
    <figure className="m-0">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`${section.name} airfoil cross-section at ${(drawnThickness * 100).toFixed(1)}% thickness${compareSection ? `, compared with ${compareSection.name}` : ""}`}
        className="block w-full"
      >
        {/* Chord line */}
        <line
          x1={toX(0)}
          x2={toX(1)}
          y1={MID_Y}
          y2={MID_Y}
          stroke="#5A6068"
          strokeOpacity={0.35}
          strokeDasharray="4 4"
          strokeWidth={1}
        />

        {/* Reference for the section pitching moment */}
        <line
          x1={quarterX}
          x2={quarterX}
          y1={MID_Y - 62}
          y2={MID_Y + 52}
          stroke="#5A6068"
          strokeOpacity={0.25}
          strokeDasharray="2 3"
          strokeWidth={1}
        />
        <text
          x={quarterX}
          y={MID_Y + 66}
          textAnchor="middle"
          fill="#5A6068"
          fontSize={12}
        >
          25% c (Cm)
        </text>

        {/* Chord end ticks */}
        <text
          x={toX(0)}
          y={MID_Y + 66}
          textAnchor="middle"
          fill="#5A6068"
          fontSize={12}
        >
          0%
        </text>
        <text
          x={toX(1)}
          y={MID_Y + 66}
          textAnchor="middle"
          fill="#5A6068"
          fontSize={12}
        >
          100% c
        </text>

        {/* Unscaled reference outline when wing thickness differs from airfoil's own */}
        {ownPath ? (
          <path
            d={ownPath}
            fill="none"
            stroke="#5A6068"
            strokeOpacity={0.45}
            strokeDasharray="3 3"
            strokeWidth={1.25}
          />
        ) : null}

        {/* Optional comparison airfoil */}
        {comparePath ? (
          <path
            d={comparePath}
            fill="none"
            stroke="#5A6068"
            strokeDasharray="7 4"
            strokeWidth={1.75}
          />
        ) : null}

        {/* Primary airfoil profile */}
        <path
          d={outlinePath}
          fill="#14171A"
          fillOpacity={0.07}
          stroke="#14171A"
          strokeWidth={2}
          strokeLinejoin="round"
        />

        {/* Mean camber line */}
        <path
          d={camberPath}
          fill="none"
          stroke="#5A6068"
          strokeDasharray="4 3"
          strokeWidth={1.25}
        />

        {/* Maximum thickness callout */}
        <line
          x1={thicknessLine.x}
          x2={thicknessLine.x}
          y1={thicknessLine.yTop}
          y2={thicknessLine.yBot}
          stroke="#14171A"
          strokeOpacity={0.55}
          strokeWidth={1.25}
        />
        <text
          x={thicknessLine.x + 8}
          y={Math.max(16, thicknessLine.yTop - 8)}
          fill="#14171A"
          fontSize={12}
          fontWeight={500}
        >
          {(drawnThickness * 100).toFixed(1)}% thick at{" "}
          {Math.round(section.maxThicknessPosition * 100)}% c
        </text>
      </svg>

      <figcaption className="mt-1 flex flex-wrap items-center gap-x-5 gap-y-1 text-small text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 bg-ink" aria-hidden />
          {section.name}
          {scaled
            ? ` scaled to ${(drawnThickness * 100).toFixed(1)}% wing thickness`
            : ""}
        </span>
        {scaled ? (
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-0 w-4 border-t border-dotted border-ink-muted"
              aria-hidden
            />
            Own thickness ({(section.thicknessToChord * 100).toFixed(1)}%)
          </span>
        ) : null}
        <span className="inline-flex items-center gap-1.5">
          <span
            className="inline-block h-0 w-4 border-t border-dashed border-ink-muted"
            aria-hidden
          />
          Mean camber line
        </span>
        {compareSection ? (
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-0 w-4 border-t-2 border-dashed border-ink-muted"
              aria-hidden
            />
            {compareSection.name} (
            {(compareSection.thicknessToChord * 100).toFixed(1)}%)
          </span>
        ) : null}
      </figcaption>
    </figure>
  );
}
