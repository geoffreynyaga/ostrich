import { expect, test } from "vitest";
import { Box3, Mesh } from "three";
import { BLADES_NAME, propeller } from "../ui/sceneRotor";

test.each([457.2, 533.4])(
  "a %d mm propeller keeps its diameter and tapers toward the tip",
  (diameter) => {
    const rotor = propeller(diameter / 1000, 0.16, true);
    const blades = rotor.getObjectByName(BLADES_NAME)!.children[0] as Mesh;
    const box = new Box3().setFromObject(blades);
    expect((box.max.y - box.min.y) * 1000).toBeCloseTo(diameter, 3);
    const points = blades.geometry.getAttribute("position");
    function chord(fraction: number) {
      const values: number[] = [];
      for (let i = 0; i < points.count; i++) {
        if (Math.abs((points.getY(i) * 2000) / diameter - fraction) < 1e-5)
          values.push(points.getZ(i));
      }
      expect(values.length).toBeGreaterThan(0);
      return ((Math.max(...values) - Math.min(...values)) * 2000) / diameter;
    }
    expect(chord(0.4)).toBeCloseTo(0.201, 1);
    expect(chord(0.9)).toBeLessThan(chord(0.4) / 2);
  }
);
