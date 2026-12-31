import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Box3, Vector3 } from "three";
import { geometryOf } from "../model/designFields";
import {
  balance,
  equipment,
  placement,
  setupId,
  type Part,
} from "../model/equipment";
import { evaluate } from "../model/evaluate";
import { writeChoices } from "../model/fields";
import { HARDWARE } from "../model/hardware";
import { batteryTravel, clashes } from "../model/packaging";
import { referenceDimensions } from "../model/referenceAirframes";
import { measuredModel } from "../ui/equipmentModels";
import { setStudyStore } from "../storage/studyStore";
import { FLYING_WING } from "./fixtures";
import { testStudy, renderDrones } from "./renderDrones";

afterEach(() => setStudyStore(null));
function example() {
  const study = testStudy({
    ...FLYING_WING,
    layout: "conventional",
    referenceAirframe: "decode1",
    airfoilDesignation: "clark-y",
    motorCount: "3",
    hardwareId: HARDWARE[0].id,
    payloadLength: "100",
    payloadWidth: "50",
    payloadHeight: "70",
    payloadMass: "0.5",
    deliveredMass: "0.5",
    outboundKm: "2",
    returnKm: "2",
    cgForwardMm: "-100",
    cgAftMm: "270",
  });
  const { draft } = study;
  for (const [field, entry] of referenceDimensions(draft)!)
    draft.choices[field.id] = String(entry.value);
  const geometry = geometryOf(draft);
  for (const p of equipment(draft, geometry, null))
    Object.assign(draft.choices, placement(p.id, p.point));
  draft.choices.equipmentSetup = setupId(draft);
  return study;
}

test("the viewer, energy model and centre of gravity share one physical pack", () => {
  const { draft } = example();
  const geometry = geometryOf(draft);
  const result = evaluate(draft);
  if (result.status !== "ok") throw Error(result.status);
  const loads = [false, true].map((end) =>
    equipment(draft, geometry, result, end)
  );
  const [parts] = loads;
  expect(parts.reduce((sum, p) => sum + p.kg!, 0)).toBeCloseTo(
    result.takeoffKg,
    7
  );
  const pack = parts.find(({ id }) => id === "battery")!;
  const box = new Box3().setFromObject(measuredModel(pack, 10), true);
  box
    .getSize(new Vector3())
    .toArray()
    .forEach((x, i) =>
      // Vertices are stored in single precision.
      expect(x * 1000).toBeCloseTo(HARDWARE[0].battery.sizeMm[i], 4)
    );
  expect(box.getCenter(new Vector3()).length()).toBeLessThan(1e-8);
  // Landing without the 0.5 kg that was delivered, from the moments by hand.
  const load = parts.find(({ group }) => group === "Payload")!;
  balance(loads[1])!.forEach((at, axis) =>
    expect(at).toBeCloseTo(
      (balance(parts)![axis] * result.takeoffKg - 0.5 * load.point[axis]) /
        (result.takeoffKg - 0.5),
      9
    )
  );
  expect(clashes(draft, geometry, parts)).toEqual([]);
  expect(
    batteryTravel(draft, geometry, loads)?.some(
      ([l, h]) => l <= pack.point[0] * 1000 && h >= pack.point[0] * 1000
    )
  ).toBe(true);
  const outside = writeChoices(draft, { "equipment.battery.y": "1000" });
  expect(evaluate(outside)).toMatchObject({
    comparable: false,
    evidence: expect.arrayContaining([
      expect.objectContaining({ id: "packaging", finding: "not-met" }),
    ]),
  });
  const conflict = writeChoices(draft, {
    "equipment.motor0.y": "0",
    "equipment.battery.x": draft.choices["equipment.payload.x"],
  });
  const messages = clashes(
    conflict,
    geometry,
    equipment(conflict, geometry, result)
  ).map(({ message }) => message);
  expect(messages).toContainEqual(expect.stringMatching(/overlaps Payload/));
  expect(messages).toContainEqual(expect.stringMatching(/propeller discs/));
});

test("battery travel intersects launch and landing moments and removes obstacles", () => {
  const { draft } = example();
  const geometry = {
    ...geometryOf(draft),
    body: { noseX: -1, length: 2, width: 1, height: 1 },
  };
  const battery: Part = {
    id: "battery",
    name: "Pack",
    kind: "battery",
    point: [0, 0, 0],
    sizeMm: [100, 50, 50],
    kg: 1,
    propDiameterMm: null,
    invalid: false,
    provisional: false,
    group: "Battery",
  };
  const payload: Part = {
    ...battery,
    id: "payload",
    kind: "cargo",
    group: "Payload",
  };
  const loads = [
    [battery, payload],
    [battery, { ...payload, kg: 0 }],
  ];
  const limits = writeChoices(draft, { cgForwardMm: "-200", cgAftMm: "200" });
  expect(batteryTravel(limits, geometry, loads)).toEqual([
    [-200, -100],
    [100, 200],
  ]);
});

test("changing drive count keeps both revisions and requires a new layout check", async () => {
  const study = example();
  const user = userEvent.setup();
  const { rows } = renderDrones("/equipment", study);
  const list = within(await screen.findByRole("list", { name: "Parts" }));
  const motors = () => list.queryAllByRole("button", { name: /^Motor \+ propeller/ });
  expect(motors()).toHaveLength(3);
  await user.click(screen.getByRole("radio", { name: "Twin" }));
  await waitFor(() =>
    expect(
      rows.get(study.id)?.revisions.map((r) => r.draft.choices.motorCount)
    ).toEqual(["3", "2"])
  );
  expect(motors()).toHaveLength(2);
  await user.click(screen.getByRole("button", { name: /Confirm layout/ }));
  expect(await screen.findByText("Centre of gravity")).toBeVisible();
  await user.click(screen.getByRole("link", { name: "Export" }));
  expect(screen.getByRole("button", { name: "STEP assembly" })).toBeEnabled();
});
