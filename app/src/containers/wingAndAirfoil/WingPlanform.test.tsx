import { render, screen } from "@testing-library/react";

import WingPlanform, { type WingPlanformProps } from "./WingPlanform";

const WING: WingPlanformProps = {
  spanM: 12,
  rootChordM: 2,
  tipChordM: 1,
  meanChordM: 1.56,
  yMgcM: 2.67,
  sweepLeadingEdgeDeg: 0,
  dihedralDeg: 0,
  incidenceDeg: 2,
  twistDeg: -3,
};

/** The corners a straight-sided SVG path passes through. */
function corners(path: Element): [number, number][] {
  const points: [number, number][] = [];
  let [x, y] = [0, 0];
  const commands = path.getAttribute("d")!.matchAll(/([MLHV])([^MLHVZ]*)/gi);
  for (const [, command, rest] of commands) {
    const numbers = rest.match(/-?[\d.]+(?:e-?\d+)?/g)!.map(Number);
    const relative = command === command.toLowerCase();
    const axes = { M: "xy", L: "xy", H: "x", V: "y" }[command.toUpperCase()]!;
    numbers.forEach((value, i) => {
      const axis = axes[i % axes.length];
      if (axis === "x") x = relative ? x + value : value;
      else y = relative ? y + value : value;
      if (axis === axes.at(-1)) points.push([x, y]);
    });
  }
  return points;
}

/** Heights drawn at each tip of a view, from the wing's own lines. */
function tips(view: string, closed: boolean) {
  const points = [...screen.getByLabelText(view).querySelectorAll("path")]
    .filter((path) => !closed || /z/i.test(path.getAttribute("d")!))
    .flatMap(corners);
  return [-1, 1].map((side) =>
    points
      .filter(([x]) => Math.abs(x - (side * WING.spanM) / 2) < 1e-9)
      .map(([, y]) => y)
  );
}

test("draws the span, sweep, taper and dihedral that were entered", () => {
  const { rerender } = render(<WingPlanform {...WING} />);
  const expectTips = (setBack: number, chord: number, rise: number) => {
    for (const ys of tips("Wing plan view", true)) {
      expect(Math.min(...ys)).toBeCloseTo(setBack, 6);
      expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(chord, 6);
    }
    for (const ys of tips("Wing front view", false))
      expect(-Math.min(...ys)).toBeCloseTo(rise, 6);
  };
  expectTips(0, 1, 0);

  rerender(
    <WingPlanform
      {...WING}
      sweepLeadingEdgeDeg={45}
      dihedralDeg={10}
      tipChordM={2}
    />
  );
  // Half span × tan 45° and half span × tan 10°.
  expectTips(6, 2, 1.057962);
});
