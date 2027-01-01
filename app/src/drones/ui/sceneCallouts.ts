import * as T from "three";

/** One name to place, in pixels on the drawing. */
export interface PlacedName {
  id: string;
  text: string;
  at: T.Vector2;
  /** What the part covers, which names keep clear of. */
  box: T.Box2;
  selected: boolean;
  /** Left out for a name that selects nothing. */
  onSelect?: () => void;
}

const SVG = "http://www.w3.org/2000/svg";
const TURNS = 16;
const REACHES = [48, 76, 108, 146, 190, 240, 300, 370];
const GAP = 5;
const BASE =
  "absolute left-0 top-0 whitespace-nowrap rounded-md px-2 py-0.5 text-small";

const overlap = (a: T.Box2, b: T.Box2) =>
  Math.max(0, Math.min(a.max.x, b.max.x) - Math.max(a.min.x, b.min.x)) *
  Math.max(0, Math.min(a.max.y, b.max.y) - Math.max(a.min.y, b.min.y));

const side = (a: T.Vector2, b: T.Vector2, c: T.Vector2) =>
  Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));

const crosses = (
  [a, b]: [T.Vector2, T.Vector2],
  [c, d]: [T.Vector2, T.Vector2]
) => side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);

/** Names beside the parts, kept at one size and clear of each other. */
export function createCallouts(layer: HTMLElement) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", "absolute inset-0 h-full w-full text-ink-body");
  const lines = document.createElementNS(SVG, "path");
  lines.setAttribute("fill", "none");
  lines.setAttribute("stroke", "currentColor");
  svg.append(lines);
  layer.append(svg);
  const tags = new Map<
    string,
    {
      element: HTMLButtonElement;
      width: number;
      height: number;
      /** The place it took last, which it keeps while it still fits. */
      spot: number;
      select?: () => void;
    }
  >();
  const tagFor = ({ id, text, selected, onSelect }: PlacedName) => {
    let tag = tags.get(id);
    if (!tag) {
      const element = document.createElement("button");
      element.type = "button";
      layer.append(element);
      const made = { element, width: 0, height: 0, spot: -1 };
      tag = made;
      tags.set(id, made);
      element.addEventListener("click", () => tags.get(id)?.select?.());
    }
    const { element } = tag;
    tag.select = onSelect;
    const look = `${BASE} ${
      selected
        ? "bg-ink font-medium text-studio-panel"
        : "bg-studio-panel text-ink"
    } ${
      onSelect
        ? "pointer-events-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink"
        : ""
    }`;
    element.hidden = false;
    element.tabIndex = onSelect ? 0 : -1;
    if (onSelect) element.setAttribute("aria-pressed", String(selected));
    if (
      element.textContent !== text ||
      element.className !== look ||
      !tag.width
    ) {
      element.textContent = text;
      element.className = look;
      tag.width = element.offsetWidth;
      tag.height = element.offsetHeight;
    }
    return tag;
  };
  return {
    /** `marks` are places already taken by other figures. */
    draw(names: PlacedName[], region: T.Box2, marks: T.Box2[]) {
      const shown = names.filter(({ at }) => region.containsPoint(at));
      const ids = new Set(shown.map(({ id }) => id));
      for (const [id, { element }] of tags)
        if (!ids.has(id)) {
          element.remove();
          tags.delete(id);
        }
      const taken = [...marks];
      const leaders: [T.Vector2, T.Vector2][] = [];
      let path = "";
      for (const name of shown) {
        const tag = tagFor(name);
        const { width, height } = tag;
        let best = { cost: Infinity, spot: 0, at: name.at, box: new T.Box2() };
        for (let spot = 0; spot < TURNS * REACHES.length; spot++) {
          const reach = REACHES[Math.floor(spot / TURNS)];
          const turn = (((spot % TURNS) + 0.5) * 2 * Math.PI) / TURNS;
          const at = new T.Vector2(
            name.at.x + Math.cos(turn) * (reach + width / 2),
            name.at.y + Math.sin(turn) * reach
          );
          const box = new T.Box2(
            new T.Vector2(at.x - width / 2 - GAP, at.y - height / 2 - GAP),
            new T.Vector2(at.x + width / 2 + GAP, at.y + height / 2 + GAP)
          );
          const leader: [T.Vector2, T.Vector2] = [name.at, at];
          let cost = reach - (spot === tag.spot ? 70 : 0);
          if (!region.containsBox(box)) cost += 3000;
          const area = (width + 2 * GAP) * (height + 2 * GAP);
          for (const other of taken) {
            const shared = overlap(box, other);
            if (shared) cost += 2000 + shared;
          }
          for (const other of shown)
            cost += (320 * overlap(box, other.box)) / area;
          for (const other of leaders)
            if (crosses(leader, other)) cost += 180;
          if (cost < best.cost) best = { cost, spot, at, box };
        }
        tag.spot = best.spot;
        taken.push(best.box);
        leaders.push([name.at, best.at]);
        tag.element.style.transform = `translate(${Math.round(best.at.x - width / 2)}px, ${Math.round(best.at.y - height / 2)}px)`;
        path += `M${name.at.x - 2} ${name.at.y}h4m-2 -2v4M${name.at.x} ${name.at.y}L${best.at.x} ${best.at.y}`;
      }
      lines.setAttribute("d", path);
    },
  };
}

/** The datum and the space around the selected part, over a section. */
export function createSectionMarks(layer: HTMLElement) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", "absolute inset-0 h-full w-full");
  const stroke = (color: string, dash = "") => {
    const line = document.createElementNS(SVG, "path");
    line.setAttribute("fill", "none");
    line.setAttribute("stroke", color);
    line.setAttribute("stroke-width", "1.5");
    if (dash) line.setAttribute("stroke-dasharray", dash);
    svg.append(line);
    return line;
  };
  const datumLine = stroke("#3662E3", "6 4");
  const clear = stroke("#14171a");
  const through = stroke("#b7361f");
  layer.append(svg);
  const label = (look: string) => {
    const element = document.createElement("div");
    element.className = `absolute whitespace-nowrap rounded px-1.5 text-small font-medium ${look}`;
    layer.append(element);
    return element;
  };
  const datumName = label("bg-studio-canvas text-chart-blue");
  datumName.textContent = "Datum, wing root leading edge";
  const gapNames = [label(""), label("")];
  return {
    draw(
      datum: [T.Vector2, T.Vector2] | null,
      gaps: { from: T.Vector2; to: T.Vector2; text: string; bad: boolean }[]
    ) {
      datumName.hidden = !datum;
      datumLine.setAttribute(
        "d",
        datum ? `M${datum[0].x} ${datum[0].y}L${datum[1].x} ${datum[1].y}` : ""
      );
      if (datum) {
        datumName.style.left = `${datum[0].x + 4}px`;
        datumName.style.top = `${datum[0].y - 22}px`;
      }
      const paths = ["", ""];
      gapNames.forEach((element, i) => {
        const gap = gaps[i];
        element.hidden = !gap;
        if (!gap) return;
        const { from, to, text, bad } = gap;
        paths[Number(bad)] +=
          `M${from.x} ${from.y}L${to.x} ${to.y}` +
          [from, to].map(({ x, y }) => `M${x - 5} ${y}h10`).join("");
        element.className = `absolute whitespace-nowrap rounded px-1.5 text-small font-medium ${
          bad ? "bg-accent-wash text-accent-dark" : "bg-studio-canvas text-ink"
        }`;
        element.textContent = text;
        element.style.left = `${from.x + 8}px`;
        element.style.top = `${(from.y + to.y) / 2 - 10}px`;
      });
      clear.setAttribute("d", paths[0]);
      through.setAttribute("d", paths[1]);
    },
  };
}

/** Repeats the lines and names laid over a drawing on a picture of it. */
export function paintOverlay(
  layer: HTMLElement,
  pen: CanvasRenderingContext2D
) {
  const origin = layer.getBoundingClientRect();
  const visible = (element: Element) =>
    getComputedStyle(element).display !== "none";
  for (const child of layer.children) {
    if (!visible(child)) continue;
    if (child instanceof SVGSVGElement) {
      for (const path of child.querySelectorAll("path")) {
        const d = path.getAttribute("d");
        if (!d) continue;
        const style = getComputedStyle(path);
        const shape = new Path2D(d);
        if (style.fill !== "none") {
          pen.globalAlpha = Number(style.fillOpacity);
          pen.fillStyle = style.fill;
          pen.fill(shape);
          pen.globalAlpha = 1;
        }
        if (style.stroke !== "none") {
          pen.strokeStyle = style.stroke;
          pen.lineWidth = parseFloat(style.strokeWidth);
          pen.setLineDash(
            style.strokeDasharray === "none"
              ? []
              : style.strokeDasharray.split(/[\s,]+/).map(parseFloat)
          );
          pen.stroke(shape);
        }
      }
      continue;
    }
    if (!child.textContent) continue;
    const style = getComputedStyle(child);
    const { left, top, width, height } = child.getBoundingClientRect();
    const [x, y] = [left - origin.left, top - origin.top];
    pen.fillStyle = style.backgroundColor;
    pen.beginPath();
    pen.roundRect(x, y, width, height, parseFloat(style.borderRadius) || 0);
    pen.fill();
    pen.fillStyle = style.color;
    pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.fillText(child.textContent, x + width / 2, y + height / 2 + 1);
  }
}
