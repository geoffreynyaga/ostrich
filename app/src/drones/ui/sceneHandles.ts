import { Vector2, Vector3 } from "three";

import type { DragHandle, HandleAxis } from "../model/dragHandles";

const UNITS: Record<HandleAxis["along"], [number, number, number]> = {
  x: [1, 0, 0],
  y: [0, 1, 0],
  z: [0, 0, 1],
};
/** Pixels moved before the direction of a drag is settled. */
const SETTLE_PX = 5;
/** Length of the line that shows a direction, in pixels. */
const ARM_PX = 44;
/** Seen this close to end on, a direction cannot be dragged. */
const LEAST_SEEN = 0.2;
const SVG = "http://www.w3.org/2000/svg";

interface Held {
  handle: DragHandle;
  side: number;
  from: Vector2;
  axis: HandleAxis | null;
  /** How far along the axis the pointer was when it settled, in metres. */
  start: number;
}

/** Dots over the 3D drawing that change the entries when dragged. */
export function createHandles(
  layer: HTMLElement,
  scene: {
    onScreen: (point: Vector3) => Vector2;
    /** How far along a line from `at` the pointer is, in metres. */
    distanceAlong: (e: PointerEvent, at: Vector3, along: Vector3) => number;
    /** The half of the aircraft nearest the camera. */
    nearSide: () => 1 | -1;
    spanM: () => number;
    redraw: () => void;
    onDrag: (changes: Record<string, string>) => void;
  }
) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", "absolute inset-0 h-full w-full");
  const arms = document.createElementNS(SVG, "path");
  arms.setAttribute("stroke", "#14171a");
  arms.setAttribute("stroke-width", "1.5");
  svg.append(arms);
  layer.append(svg);
  const names = Object.keys(UNITS).map(() => {
    const element = document.createElement("div");
    element.className =
      "absolute whitespace-nowrap -translate-x-1/2 -translate-y-1/2 rounded bg-studio-canvas px-1.5 text-small font-medium text-ink";
    layer.append(element);
    return element;
  });
  const dots = new Map<string, HTMLElement>();
  let handles: DragHandle[] = [];
  let over: string | null = null;
  let held: Held | null = null;

  const placeOf = ({ at: [x, y, z] }: DragHandle, side: number) =>
    new Vector3(x, y * side, z);
  const worldOf = ({ along }: HandleAxis, side: number) => {
    const world = new Vector3(...UNITS[along]);
    if (along === "y") world.y = side;
    return world;
  };
  /** The directions of a handle that show, as pixels for each metre. */
  function seen({ axes, ...handle }: DragHandle, side: number) {
    const at = placeOf({ axes, ...handle }, side);
    const step = scene.spanM() / 100;
    const from = scene.onScreen(at);
    const perMetre = (world: Vector3) =>
      scene
        .onScreen(at.clone().addScaledVector(world, step))
        .sub(from)
        .divideScalar(step);
    const most = Math.max(
      ...Object.values(UNITS).map((unit) =>
        perMetre(new Vector3(...unit)).length()
      )
    );
    return axes
      .map((axis) => ({ axis, line: perMetre(worldOf(axis, side)) }))
      .filter(({ line }) => line.length() > LEAST_SEEN * most);
  }

  function addDot(id: string) {
    const dot = document.createElement("div");
    dot.dataset.handle = id;
    // The entries beside the drawing do the same from the keyboard.
    dot.ariaHidden = "true";
    dot.className =
      "group pointer-events-auto absolute flex size-6 -translate-x-1/2 -translate-y-1/2 cursor-move touch-none items-center justify-center";
    const mark = document.createElement("div");
    mark.className =
      "size-2.5 rounded-full border-[1.5px] border-ink bg-white group-hover:size-3.5";
    dot.append(mark);
    dot.addEventListener("pointerenter", () => {
      over = id;
      scene.redraw();
    });
    dot.addEventListener("pointerleave", () => {
      if (over === id) over = null;
      scene.redraw();
    });
    dot.addEventListener("pointerdown", (e) => {
      const handle = handles.find((item) => item.id === id);
      if (e.button !== 0 || !handle) return;
      e.preventDefault();
      dot.setPointerCapture(e.pointerId);
      held = {
        handle,
        side: scene.nearSide(),
        from: new Vector2(e.clientX, e.clientY),
        axis: null,
        start: 0,
      };
    });
    dot.addEventListener("pointermove", (e) => {
      if (!held) return;
      const { handle, side } = held;
      const at = placeOf(handle, side);
      if (!held.axis) {
        const moved = new Vector2(e.clientX, e.clientY).sub(held.from);
        if (moved.length() < SETTLE_PX) return;
        const matches = seen(handle, side).map(({ axis, line }) => ({
          axis,
          match: Math.abs(line.normalize().dot(moved)),
        }));
        if (!matches.length) return;
        held.axis = matches.reduce((best, next) =>
          next.match > best.match ? next : best
        ).axis;
        held.start = scene.distanceAlong(e, at, worldOf(held.axis, side));
      }
      const metres =
        scene.distanceAlong(e, at, worldOf(held.axis, side)) - held.start;
      if (Number.isFinite(metres)) scene.onDrag(held.axis.to(metres));
    });
    const release = () => {
      held = null;
      scene.redraw();
    };
    dot.addEventListener("pointerup", release);
    dot.addEventListener("pointercancel", release);
    layer.append(dot);
    dots.set(id, dot);
    return dot;
  }

  return {
    draw(next: DragHandle[]) {
      handles = next;
      const side = held?.side ?? scene.nearSide();
      for (const [id, dot] of dots)
        if (id !== held?.handle.id && !next.some((item) => item.id === id)) {
          dot.remove();
          dots.delete(id);
        }
      for (const handle of next) {
        const dot = dots.get(handle.id) ?? addDot(handle.id);
        const { x, y } = scene.onScreen(placeOf(handle, side));
        dot.style.left = `${x}px`;
        dot.style.top = `${y}px`;
      }
      const shown = next.find(({ id }) => id === (held?.handle.id ?? over));
      const lines = shown
        ? seen(shown, side).filter(
            ({ axis }) => !held?.axis || axis.along === held.axis.along
          )
        : [];
      const from = shown && scene.onScreen(placeOf(shown, side));
      let path = "";
      names.forEach((name, index) => {
        name.hidden = !lines[index];
        if (!lines[index] || !from) return;
        const { axis, line } = lines[index];
        const arm = line.normalize().multiplyScalar(ARM_PX);
        path += `M${from.x - arm.x} ${from.y - arm.y}L${from.x + arm.x} ${from.y + arm.y}`;
        name.textContent = `${axis.label} ${axis.value}`;
        name.style.left = `${from.x + arm.x * 1.4}px`;
        name.style.top = `${from.y + arm.y * 1.4}px`;
      });
      arms.setAttribute("d", path);
    },
  };
}
