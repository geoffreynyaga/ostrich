import { tile } from "../model/tile";

test("each tile has the area of its share and stays inside the rectangle", () => {
  const values = [45, 22, 12, 9, 6, 4, 2];
  const tiles = tile(values, 860, 340);
  tiles.forEach(({ x, y, width, height }, i) => {
    expect(width * height).toBeCloseTo((values[i] / 100) * 860 * 340, 6);
    expect(x).toBeGreaterThanOrEqual(-1e-9);
    expect(y).toBeGreaterThanOrEqual(-1e-9);
    expect(x + width).toBeLessThanOrEqual(860 + 1e-6);
    expect(y + height).toBeLessThanOrEqual(340 + 1e-6);
  });
  tiles.forEach((a, i) =>
    tiles.slice(i + 1).forEach((b) => {
      const across = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      const down = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      expect(Math.min(across, down)).toBeLessThanOrEqual(1e-6);
    })
  );
});

test("one value takes the whole rectangle", () => {
  expect(tile([3], 10, 4)).toEqual([{ x: 0, y: 0, width: 10, height: 4 }]);
});
