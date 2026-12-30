export interface Tile {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Fills a rectangle with one tile for each value, each with that value's share
 * of the area. Rows are kept as near square as the order allows, after Bruls,
 * Huizing and van Wijk, Squarified Treemaps, 2000. Give the largest value first.
 */
export function tile(values: number[], width: number, height: number): Tile[] {
  const total = values.reduce((sum, value) => sum + value, 0);
  const areas = values.map((value) => (value / total) * width * height);
  const tiles: Tile[] = [];
  let left: Tile = { x: 0, y: 0, width, height };

  while (tiles.length < areas.length) {
    const side = Math.min(left.width, left.height);
    const worst = (row: number[]) => {
      const depth = row.reduce((sum, area) => sum + area, 0) / side;
      return Math.max(
        ...row.map((area) => Math.max(depth ** 2 / area, area / depth ** 2))
      );
    };
    const rest = areas.slice(tiles.length);
    let count = 1;
    while (
      count < rest.length &&
      worst(rest.slice(0, count + 1)) <= worst(rest.slice(0, count))
    )
      count += 1;

    const row = rest.slice(0, count);
    const depth = row.reduce((sum, area) => sum + area, 0) / side;
    const upright = left.width >= left.height;
    let along = 0;
    for (const area of row) {
      const length = area / depth;
      tiles.push(
        upright
          ? { x: left.x, y: left.y + along, width: depth, height: length }
          : { x: left.x + along, y: left.y, width: length, height: depth }
      );
      along += length;
    }
    left = upright
      ? { ...left, x: left.x + depth, width: left.width - depth }
      : { ...left, y: left.y + depth, height: left.height - depth };
  }
  return tiles;
}
