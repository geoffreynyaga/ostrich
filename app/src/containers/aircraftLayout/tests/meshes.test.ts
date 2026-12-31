import * as T from "three";
import { buildAircraft, disposeTree } from "../meshes";
import {
  checks,
  personInPropExclusion,
  propExclusionGuides,
  rad,
  surfacePoint,
  type SceneData,
} from "../../../domain/layout/model";
const wing = {
  x: 2,
  y: 0,
  reach: 5,
  root: 2,
  taper: 0.5,
  ratio: 0.12,
  sweep: 0,
  incidence: 0,
  twist: 0,
  dihedral: 3,
  ribs: 7,
};
const aircraft: SceneData = {
  finish: "aluminium",
  body: { length: 8, depth: 1.5, width: 1.4 },
  wing,
  people: [
    { at: [2.5, -0.2, 0], height: 0.86, pilot: true, name: "Pilot", row: 0 },
  ],
  engines: [{ at: [0, 0, 0], size: [0.8, 0.6, 0.9], cylinders: 4 }],
  prop: { diameter: 2, hub: 0.2, blades: 3 },
  tanks: [{ at: [2.6, 0.06, 1.1], size: [0.3, 0.05, 0.5] }],
  gear: {
    nose: 1,
    main: 3,
    axle: -0.75,
    mainLeg: 0.5,
    noseLeg: 0.4,
    track: 2,
    width: 0.15,
    diameter: 0.4,
  },
};
test.each(["solid", "transparent", "open"] as const)(
  "draws finite %s meshes to scale",
  (skin) => {
    const model = buildAircraft(aircraft, skin, true, null);
    const wingGroup = model.getObjectByName("wing")!;
    expect(
      new T.Box3().setFromObject(wingGroup).getSize(new T.Vector3()).z
    ).toBeCloseTo(10);
    if (skin === "open") {
      const stations = new Set<number>();
      wingGroup.traverse((part) => {
        if (!(part instanceof T.Mesh)) return;
        const box = new T.Box3().setFromObject(part);
        if (box.max.z - box.min.z < 1e-5 && box.max.x - box.min.x > 0.9)
          stations.add(Math.round(box.min.z * 1000) || 0);
      });
      for (let i = -6; i <= 6; i++)
        expect(stations.has(Math.round(i * 5000 / 6))).toBe(true);
    }
    model.traverse((o) => {
      if (o instanceof T.Mesh)
        expect(
          o.geometry.attributes.position.array.every(Number.isFinite)
        ).toBe(true);
    });
    disposeTree(model);
  }
);
test("checks disc clearance and reports occupant limits only for defined envelopes", () => {
  expect(checks(aircraft)).toEqual([expect.stringContaining("ground")]);
  expect(
    checks({ ...aircraft, cabin: { width: 0.3, height: 0.5, floor: 0 } })
  ).toContainEqual(expect.stringContaining("Pilot"));
  expect(checks({ finish: null })).toEqual([]);
});

test("swept wing tanks shear along wing sweep and dihedral on both sides", () => {
  const sweptWing = {
    x: 4.5,
    y: -0.4,
    reach: 7.6,
    root: 2.6,
    taper: 0.4,
    ratio: 0.12,
    sweep: 18,
    incidence: 0,
    twist: 0,
    dihedral: 3,
    ribs: 9,
  };
  const sweepTan = Math.tan(rad(18));
  const dihedralTan = Math.tan(rad(3));
  const portTank = {
    at: [5.65 + 2 * sweepTan, -0.4 + 2 * dihedralTan, -2] as [
      number,
      number,
      number,
    ],
    size: [0.7, 0.12, 1.2] as [number, number, number],
  };
  const starboardTank = {
    at: [5.65 + 2 * sweepTan, -0.4 + 2 * dihedralTan, 2] as [
      number,
      number,
      number,
    ],
    size: [0.7, 0.12, 1.2] as [number, number, number],
  };
  const centreTank = {
    at: [5.65, -0.4, 0] as [number, number, number],
    size: [0.7, 0.12, 0.6] as [number, number, number],
  };

  const model = buildAircraft(
    { finish: "aluminium", wing: sweptWing, tanks: [portTank, starboardTank] },
    "transparent",
    false,
    null
  );
  model.updateMatrixWorld(true);
  const tanks = model.getObjectByName("tanks")!;
  const face = (z: number) => {
    const bounds = new T.Box3();
    tanks.traverse((part) => {
      if (!(part instanceof T.Mesh)) return;
      const positions = part.geometry.getAttribute("position");
      for (let i = 0; i < positions.count; i++) {
        const point = new T.Vector3().fromBufferAttribute(positions, i).applyMatrix4(part.matrixWorld);
        if (Math.abs(point.z - z) < 1e-4) bounds.expandByPoint(point);
      }
    });
    expect(bounds.isEmpty()).toBe(false);
    return bounds.getCenter(new T.Vector3());
  };
  for (const side of [-1, 1]) {
    const shift = face(side * 2.6).sub(face(side * 1.4));
    expect(shift.x).toBeCloseTo(1.2 * sweepTan, 5);
    expect(shift.y).toBeCloseTo(1.2 * dihedralTan, 5);
  }
  disposeTree(model);

  // Centre tank stays unsheared even with a swept wing.
  const centreModel = buildAircraft(
    { finish: "aluminium", wing: sweptWing, tanks: [centreTank] },
    "transparent",
    false,
    null
  );
  const centreBody = centreModel.getObjectByName("tanks")!;
  const centreSize = new T.Box3()
    .setFromObject(centreBody)
    .getSize(new T.Vector3());
  expect(centreSize.x).toBeCloseTo(0.7, 2);
  expect(centreSize.z).toBeCloseTo(0.6, 2);
  disposeTree(centreModel);
});

test("swept wing tank clearance accepts tanks inside the swept wingbox and flags protrusions", () => {
  const sweptWing = {
    x: 4.5,
    y: -0.4,
    reach: 7.6,
    root: 2.6,
    taper: 0.4,
    ratio: 0.12,
    sweep: 18,
    incidence: 0,
    twist: 0,
    dihedral: 3,
    ribs: 9,
  };
  const sweepTan = Math.tan(rad(18));
  const dihedralTan = Math.tan(rad(3));
  const fitTanks = [-2, 2].map((z) => ({
    at: [5.65 + Math.abs(z) * sweepTan, -0.4 + Math.abs(z) * dihedralTan, z] as [
      number,
      number,
      number,
    ],
    size: [0.7, 0.12, 1.2] as [number, number, number],
  }));
  expect(
    checks({ finish: "aluminium", wing: sweptWing, tanks: fitTanks })
  ).toEqual([]);

  // Tank left at the unswept root station juts ahead of the swept leading edge.
  const unsweptPos = [
    {
      at: [5.65, -0.4 + 2 * dihedralTan, 2] as [number, number, number],
      size: [0.7, 0.12, 1.2] as [number, number, number],
    },
  ];
  expect(
    checks({ finish: "aluminium", wing: sweptWing, tanks: unsweptPos })
  ).toEqual([expect.stringContaining("symmetric wing thickness envelope")]);

  // Tank crossing the centreline is flagged.
  const acrossRoot = [
    {
      at: [5.65 + 0.3 * sweepTan, -0.4 + 0.3 * dihedralTan, 0.3] as [
        number,
        number,
        number,
      ],
      size: [0.7, 0.12, 1.2] as [number, number, number],
    },
  ];
  expect(
    checks({ finish: "aluminium", wing: sweptWing, tanks: acrossRoot })
  ).toEqual([expect.stringContaining("symmetric wing thickness envelope")]);
});

test("enforces the FAR 23.771 ±5° propeller plane exclusion zone for pilots and flags passengers", () => {
  const twinEngines: SceneData["engines"] = [
    { at: [2.8, 0, -2.1], size: [0.8, 0.6, 0.9], cylinders: 4 },
    { at: [2.8, 0, 2.1], size: [0.8, 0.6, 0.9], cylinders: 4 },
  ];
  const twin: SceneData = {
    ...aircraft,
    gear: undefined,
    engines: twinEngines,
    prop: { diameter: 1.8, hub: 0.2, blades: 2 },
    people: [
      {
        at: [2.42, -0.2, -0.2],
        height: 0.88,
        pilot: true,
        name: "Pilot 1",
        row: 0,
      },
      {
        at: [3.52, -0.2, -0.2],
        height: 0.88,
        pilot: false,
        name: "Passenger 1",
        row: 1,
      },
    ],
  };
  const warnings = checks(twin);
  expect(warnings).toContainEqual(expect.stringMatching(/Pilot 1.*FAR 23\.771/));
  expect(warnings).toContainEqual(
    expect.stringMatching(/Passenger 1.*Avoid placing passenger seats/)
  );

  // Move pilot forward and passenger aft outside the ±5° cone (as in Fig. 8.18).
  const clear: SceneData = {
    ...twin,
    people: [
      { ...twin.people![0], at: [2.2, -0.2, -0.2] },
      { ...twin.people![1], at: [3.85, -0.2, -0.2] },
    ],
  };
  expect(personInPropExclusion(clear.people![0], twinEngines)).toBe(false);
  expect(personInPropExclusion(clear.people![1], twinEngines)).toBe(false);
  expect(checks(clear)).toEqual([]);

  expect(propExclusionGuides(twin)!.occupied).toBe(true);
  expect(propExclusionGuides(clear)!.occupied).toBe(false);
  expect(propExclusionGuides({ ...twin, people: undefined })!.occupied).toBe(
    false
  );
});

test.each(["solid", "transparent", "open"] as const)(
  "joins engines ahead of the wing to it in the %s view",
  (skin) => {
    const model = buildAircraft(
      {
        finish: "aluminium",
        wing,
        engines: [-2, 2].map((z) => ({
          at: [0.7, 0.1, z],
          size: [0.8, 0.6, 0.9],
        })),
      },
      skin,
      false,
      null
    );
    const engines = model.children.filter((o) => o.name === "engines");
    expect(engines).toHaveLength(2);
    engines.forEach((engine, i) => {
      const leading = surfacePoint(wing, 0, 0, 0.4, i ? 1 : -1);
      expect(new T.Box3().setFromObject(engine).max.x).toBeGreaterThan(
        leading[0]
      );
    });
    disposeTree(model);
  }
);

test("builds ±5° exclusion guide geometry for both propellers", () => {
  const twin: SceneData = {
    ...aircraft,
    engines: [
      { at: [2.0, 0, -2.1], size: [0.8, 0.6, 0.9], cylinders: 4 },
      { at: [2.0, 0, 2.1], size: [0.8, 0.6, 0.9], cylinders: 4 },
    ],
  };
  const guides = propExclusionGuides(twin)!;
  for (const z of [-2.1, 2.1]) {
    const slopes = guides.planLines
      .filter(([start]) => start[2] === z)
      .map(([a, b]) => (b[0] - a[0]) / Math.abs(b[2] - a[2]));
    const limit = Math.tan(5 * Math.PI / 180);
    expect(Math.min(...slopes)).toBeCloseTo(-limit, 6);
    expect(Math.max(...slopes)).toBeCloseTo(limit, 6);
  }
});
