import { useRef, useState } from "react";
import { bounds } from "../model/extrusion";
import { normalOf, type Face, type Point } from "../model/mesh";

/** Orthographic inspection. The mesh is the same local solid sent to STEP. */
export function SolidPreview({ faces }: { faces: Face[] }) {
  const [[yaw, pitch], setAngles] = useState([0.57, 0.72]);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    a = Math.sin(pitch),
    b = Math.cos(pitch);
  const project = ([x, y, z]: Point): Point => [
    x * c + y * s,
    (-x * s + y * c) * a - z * b,
    (-x * s + y * c) * b + z * a,
  ];
  const polygons = faces.map((f) => f.map(project));
  const { x, y, w, h } = bounds(polygons.flat().map((p) => [p[0], p[1]]));
  const scale = Math.min(232 / w, 128 / h);
  const depth = (p: Face) => p.reduce((sum, v) => sum + v[2], 0) / p.length;
  return (
    <svg
      aria-label="Extrusion preview"
      viewBox="0 0 260 150"
      className="block w-full cursor-grab select-none rounded-lg border border-slate-200 bg-slate-50 active:cursor-grabbing"
      style={{ touchAction: "none" }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX - yaw * 70, y: e.clientY + pitch * 70 };
      }}
      onPointerMove={(e) => {
        if (drag.current)
          setAngles([
            (e.clientX - drag.current.x) / 70,
            (drag.current.y - e.clientY) / 70,
          ]);
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      <title>Drag to orbit the solid</title>
      {polygons
        .sort((a, b) => depth(a) - depth(b))
        .map((face, i) => {
          const n = normalOf(face);
          if (n[2] <= 0) return null;
          const light =
            (-0.25 * n[0] + 0.7 * n[1] + 0.5 * n[2]) / Math.hypot(...n);
          const fill = "hsl(210 55% " + (54 + light * 27) + "%)";
          return (
            <polygon
              key={i}
              points={face
                .map(([u, v]) =>
                  [
                    130 + (u - x - w / 2) * scale,
                    75 + (v - y - h / 2) * scale,
                  ].join(",")
                )
                .join(" ")}
              fill={fill}
              stroke={fill}
              strokeWidth=".6"
            />
          );
        })}
    </svg>
  );
}
