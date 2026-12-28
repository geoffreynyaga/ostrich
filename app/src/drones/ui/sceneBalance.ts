import type { Vector2 } from "three";

import type { CgRange } from "../model/balanceLimits";
import type { Point } from "../model/mesh";

export interface BalanceMark {
  /** Allowed balance points in metres aft of the datum. */
  forward: number | null;
  aft: number | null;
  /** What is wrong, in a few words. */
  alert: string | null;
}

export const balanceMark = (
  { forwardMm, aftMm }: CgRange,
  alert: string | null
): BalanceMark => ({
  forward: forwardMm === null ? null : forwardMm / 1000,
  aft: aftMm === null ? null : aftMm / 1000,
  alert,
});

export interface MotorMark {
  at: Point;
  text: string;
  /** Cannot hold its share, rather than only less than recommended. */
  failed: boolean;
}

/** Half the length of a limit line, as a share of the span. */
const REACH = 0.06;
const SVG = "http://www.w3.org/2000/svg";
const LABEL =
  "absolute whitespace-nowrap rounded-md px-2.5 py-1 text-copy font-semibold";

/** The allowed balance range and its alerts, laid over the 3D drawing. */
export function createBalanceOverlay(layer: HTMLElement) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", "absolute inset-0 h-full w-full");
  const path = (attributes: Record<string, string>) => {
    const element = document.createElementNS(SVG, "path");
    for (const [name, value] of Object.entries(attributes))
      element.setAttribute(name, value);
    svg.append(element);
    return element;
  };
  const band = path({ fill: "#fdfcfa", "fill-opacity": "0.65" });
  const limits = path({
    fill: "none",
    stroke: "#b7361f",
    "stroke-width": "2",
    "stroke-dasharray": "6 4",
  });
  const leader = path({ fill: "none", stroke: "#b7361f" });
  const label = () => {
    const element = document.createElement("div");
    layer.append(element);
    return element;
  };
  layer.append(svg);
  const alert = label();
  alert.className = `${LABEL} -translate-y-1/2 bg-accent-wash text-accent-dark`;
  const motors: HTMLElement[] = [];

  return {
    draw(
      cg: Point | null,
      mark: BalanceMark | null,
      shortfalls: MotorMark[],
      {
        onScreen,
        spanM,
        side,
        top,
      }: {
        onScreen: (point: Point) => Vector2;
        spanM: number;
        /** Seen from the side, where a line across has no length. */
        side: boolean;
        /** Seen from above, where the parts list sits to the right. */
        top: boolean;
      }
    ) {
      const reach = spanM * REACH;
      const lineAt = (x: number) =>
        [-reach, reach].map((out) =>
          onScreen(side ? [x, cg![1], cg![2] + out] : [x, cg![1] + out, cg![2]])
        );
      const ends = [mark?.forward ?? null, mark?.aft ?? null].map((x) =>
        cg && x !== null ? lineAt(x) : null
      );
      const [front, back] = ends;
      band.setAttribute(
        "d",
        front && back && mark!.forward! < mark!.aft!
          ? `M${[front[0], front[1], back[1], back[0]]
              .map(({ x, y }) => `${x} ${y}`)
              .join("L")}Z`
          : ""
      );
      limits.setAttribute(
        "d",
        ends
          .map((line) =>
            line ? `M${line.map(({ x, y }) => `${x} ${y}`).join("L")}` : ""
          )
          .join("")
      );

      alert.hidden = !(cg && mark?.alert);
      leader.setAttribute("d", "");
      if (cg && mark?.alert) {
        const at = onScreen(cg);
        const to = { x: at.x + (top ? -56 : 56), y: at.y + 56 };
        leader.setAttribute("d", `M${at.x} ${at.y}L${to.x} ${to.y}`);
        alert.className = `${LABEL} -translate-y-1/2 bg-accent-wash text-accent-dark ${
          top ? "-translate-x-full" : ""
        }`;
        alert.textContent = mark.alert;
        alert.style.left = `${to.x}px`;
        alert.style.top = `${to.y}px`;
      }

      while (motors.length < shortfalls.length) motors.push(label());
      motors.forEach((element, index) => {
        const motor = shortfalls[index];
        element.hidden = !motor;
        if (!motor) return;
        const { x, y } = onScreen(motor.at);
        element.className = `${LABEL} -translate-x-1/2 -translate-y-full ${
          motor.failed
            ? "bg-accent-wash text-accent-dark"
            : "bg-attention-wash text-ink"
        }`;
        element.textContent = motor.text;
        element.style.left = `${x}px`;
        element.style.top = `${y - 14}px`;
      });
    },
  };
}
