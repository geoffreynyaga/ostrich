import { cadAssembly } from "../model/cad";
import { geometryOf } from "../model/designFields";
import survey from "../model/designs/vtol-survey.json";
import { equipment, type Part } from "../model/equipment";
import { evaluate } from "../model/evaluate";
import { writeChoices } from "../model/fields";
import { bodyTopAt, roomBetween } from "../model/geometry";
import { clashes, tankOf } from "../model/packaging";
import { racksOf } from "../model/resting";
import { roughMasses, startsOf } from "../model/starts";
import { FLYING_WING } from "./fixtures";
import { testStudy } from "./renderDrones";

const placed = (changes: Record<string, string> = {}) => {
  const draft = writeChoices(testStudy(survey).draft, changes);
  const geometry = geometryOf(draft);
  const parts = equipment(draft, geometry, null);
  const byId = (id: string) => parts.find((part) => part.id === id)!;
  const messages = clashes(draft, geometry, parts).map(({ message }) => message);
  return { draft, geometry, parts, byId, messages };
};
const bottom = ({ point, sizeMm }: Part) => point[2] - sizeMm![2] / 2000;
const top = ({ point, sizeMm }: Part) => point[2] + sizeMm![2] / 2000;

test("parts inside the body stand on its floor, whatever height was saved", () => {
  for (const bodyHeight of ["0.2", "0.26"]) {
    const { geometry, parts, byId, messages } = placed({
      bodyHeight,
      "equipment.esc0.z": "30",
      "equipment.battery.z": "0",
    });
    const inside = parts.filter(({ seat }) => seat === "floor");
    expect(inside.map(({ id }) => id).sort()).toEqual([
      "battery",
      "computer",
      "esc0",
      "payload",
      "receiver",
    ]);
    for (const part of inside) {
      const { point, sizeMm } = part;
      const [x, half] = [point[0] - geometry.body!.noseX, sizeMm![0] / 2000];
      const [floor] = roomBetween(
        geometry.body!,
        [x - half, x + half],
        0,
        sizeMm![1] / 1000
      )!;
      expect(bottom(part), part.id).toBeCloseTo(floor, 5);
    }
    expect(bottom(byId("battery"))).toBeCloseTo(-Number(bodyHeight) / 2, 3);
    expect(messages).toEqual([]);
  }
});

test("electronics moved over the battery go on a printed rack, flight controller on top", () => {
  const over = {
    "equipment.companion.fitted": "yes",
    "equipment.companion.x": "60",
    "equipment.companion.y": "0",
    "equipment.companion.length": "82",
    "equipment.companion.width": "58",
    "equipment.companion.height": "11.5",
    "equipment.computer.x": "60",
    equipmentSetup: `${survey.equipmentSetup}-companion`,
  };
  const { draft, geometry, parts, byId, messages } = placed(over);
  const [battery, companion, computer] = ["battery", "companion", "computer"].map(byId);
  expect(companion.shelfOver).toBe("battery");
  expect(computer.shelfOver).toBe("companion");
  expect(bottom(companion)).toBeGreaterThan(top(battery));
  expect(bottom(computer)).toBeGreaterThan(top(companion));
  expect(messages).toEqual([]);

  const [rack] = racksOf(geometry.body, parts);
  expect(rack.shelves).toHaveLength(2);
  expect(rack.posts).toHaveLength(4);
  const names = cadAssembly({ draft, geometry, parts, issues: [] }).bodies.map(
    ({ name }) => name
  );
  expect(names.filter((name) => name.startsWith("Electronics rack"))).toHaveLength(6);

  expect(placed({ ...over, bodyHeight: "0.09" }).messages).toContainEqual(
    expect.stringMatching(/^The rack for .* does not fit the body/)
  );
});

test("a suggested part goes on a rack only when the floor is full", () => {
  const { draft } = testStudy({
    ...survey,
    "equipment.receiver.x": "-360",
    "equipment.battery.x": "10",
  });
  const { "equipment.computer.x": _, ...choices } = draft.choices;
  const open = { ...draft, choices };
  const end = { width: 1, height: 1, corner: 0, rise: 0 };
  const computerIn = (length: number) => {
    const geometry = {
      ...geometryOf(open),
      body: {
        noseX: -0.51,
        length,
        width: 0.15,
        height: 0.2,
        sections: [
          { at: 0, ...end },
          { at: 1, ...end },
        ],
      },
    };
    const parts = equipment(open, geometry, null);
    expect(racksOf(geometry.body, parts)).toHaveLength(length < 1 ? 1 : 0);
    return parts.find(({ id }) => id === "computer")!;
  };
  expect(computerIn(0.64).shelfOver).toBe("battery");
  expect(computerIn(1.6).shelfOver).toBeUndefined();
});

test("the GPS sits on top of the body and is checked for 10 cm in every direction", () => {
  const { geometry, byId, messages } = placed();
  const gps = byId("gps");
  expect(gps.sizeMm).toEqual([50, 50, 14.4]);
  expect(bottom(gps)).toBeCloseTo(bodyTopAt(geometry.body!, gps.point[0]), 3);
  expect(messages).toEqual([]);

  const near = /^GPS \+ compass is .* cm from Main battery\. Keep at least 10 cm/;
  // Over the battery in a shallow body, then beside it and ahead of it.
  const over = { "equipment.gps.x": "60" };
  expect(placed(over).messages).toEqual([]);
  expect(placed({ ...over, bodyHeight: "0.15" }).messages).toContainEqual(
    expect.stringMatching(near)
  );
  expect(
    placed({ bodyHeight: "0.15", "equipment.gps.x": "-140" }).messages
  ).not.toContainEqual(expect.stringMatching(near));
  expect(
    placed({ bodyHeight: "0.15", "equipment.gps.x": "60", "equipment.gps.y": "200" })
      .messages
  ).not.toContainEqual(expect.stringMatching(near));
});

test("every petrol aircraft has a tank, drawn before its engine is chosen", () => {
  const { draft } = testStudy({
    launch: "wheels",
    layout: "conventional",
    role: "survey",
    payloadMass: "2",
    propulsionType: "reciprocating",
  });
  const starts = startsOf(draft);
  const parts = equipment(
    draft,
    geometryOf(starts.preview),
    null,
    false,
    starts.preview,
    roughMasses(starts)
  );
  const { tank, holdsL } = tankOf(parts)!;
  expect(tank.estimate!.sizeMm.every((mm) => mm > 0)).toBe(true);
  expect(tank.seat).toBe("floor");
  expect(holdsL).toBeNull();
  const electric = testStudy(FLYING_WING).draft;
  expect(tankOf(equipment(electric, geometryOf(electric), null))).toBeNull();
});

test("the GPS keeps its own mass and the other electronics share the rest", () => {
  const { draft, geometry } = placed();
  const result = evaluate(draft);
  if (result.status !== "ok") throw Error(result.status);
  const electronics = equipment(draft, geometry, result).filter(
    ({ group }) => group === "Avionics"
  );
  expect(electronics.find(({ id }) => id === "gps")!.kg).toBeCloseTo(0.032, 9);
  expect(electronics.reduce((sum, { kg }) => sum + kg!, 0)).toBeCloseTo(
    result.items.find(({ label }) => label === "Avionics")!.kg,
    9
  );
});
