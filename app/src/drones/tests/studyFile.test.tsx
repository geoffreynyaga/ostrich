import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import * as downloads from "../../components/download";
import { checkAssembly, evaluateFlight } from "../model/evaluate";
import { writeChoices } from "../model/fields";
import { readStudyFile } from "../model/revisions";
import { startsOf } from "../model/starts";
import { studyFile } from "../model/studyFile";
import type { StudyRecord } from "../model/study";
import { setStudyStore } from "../storage/studyStore";
import { FLYING_WING } from "./fixtures";
import { openSection, renderDrones, testStudy } from "./renderDrones";

afterEach(() => {
  setStudyStore(null);
  vi.restoreAllMocks();
});

function fileOf(study: StudyRecord) {
  const result = checkAssembly(study.draft, evaluateFlight(study.draft));
  return studyFile(
    study,
    startsOf(study.draft),
    result.status === "ok" ? result : null
  );
}

test("the drawn aircraft is in the file, with its estimates marked", () => {
  const study = testStudy({ layout: "conventional", span: "2" });
  const { derived, study: stored } = fileOf(study);

  expect(derived!.geometry.wing!.stations.at(-1)!.y).toBe(1);
  expect(derived!.geometry.body!.length).toBeGreaterThan(0);
  const estimated = derived!.estimates.map(({ id }) => id);
  expect(estimated).toContain("rootChord");
  expect(estimated).not.toContain("span");
  const battery = derived!.parts.find(({ id }) => id === "battery")!;
  expect(battery.estimated).toEqual(["at", "sizeMm"]);
  expect(battery.sizeMm).toHaveLength(3);
  expect(stored.draft.choices).toEqual({ layout: "conventional", span: "2" });
});

test("confirming a suggested value takes it off the estimates", () => {
  const study = testStudy({ ...FLYING_WING, "equipment.battery.x": "120" });
  const suggested = {
    ...study,
    draft: { ...study.draft, provisional: ["span"] },
  };
  expect(fileOf(suggested).derived!.estimates).toContainEqual(
    expect.objectContaining({ id: "span", value: "4", unit: "m" })
  );
  const confirmed = {
    ...suggested,
    draft: writeChoices(suggested.draft, { span: "4" }),
  };
  expect(
    fileOf(confirmed).derived!.estimates.map(({ id }) => id)
  ).not.toContain("span");
});

test("importing the file reads the study and ignores the drawn values", async () => {
  const study = testStudy(FLYING_WING);
  const file = fileOf(study);
  expect(file.derived).not.toBeNull();
  expect(await readStudyFile(JSON.stringify(file))).toEqual(study);
});

const TEST_DRONE: Record<string, string> = {
  brief:
    "Survey a site 15 km away with a 1 kg camera for 20 minutes and return. Separate lift rotors take off and land vertically.",
  role: "survey",
  profile: "station-return",
  outboundKm: "15",
  returnKm: "15",
  pack: "same",
  launchElevation: "0",
  ceilingDatum: "launch",
  cruiseDatum: "launch",
  ceiling: "120",
  outboundAltitude: "120",
  stationAltitude: "120",
  returnAltitude: "120",
  requiredTime: "20",
  timeMeasure: "station",
  payloadLength: "140",
  payloadWidth: "90",
  payloadHeight: "90",
  payloadMass: "1",
  payloadEvent: "retain",
  mount: "internal",
  launch: "vtol",
  referenceAirframe: "decode1",
  layout: "conventional",
  material: "carbon fibre",
  lift: "separate",
  outline: "straight",
  span: "2.9483",
  rootChord: "0.3276",
  tipChord: "0.3276",
  sweep: "0",
  dihedral: "2",
  thickness: "15",
  bodyLength: "1.934475",
  bodyWidth: "0.15",
  bodyHeight: "0.2",
  bodyShape: "sections",
  bodySections:
    "0 40 40 100 -4; 2 66 66 80 -3; 6 90 90 55 -1; 11 100 100 42 0; 52 100 100 42 0; 60 72 70 50 6; 66 38 32 80 12; 100 34 28 100 12",
  finSpan: "0.586",
  finRoot: "0.1953",
  finTip: "0.1953",
  finSweep: "0",
  finPosition: "1.028075",
  tailplaneSpan: "0.7974",
  airfoilDesignation: "clark-y",
  tailplaneRoot: "0.1993",
  tailplaneTip: "0.1993",
  tailplaneSweep: "0",
  tailplanePosition: "1.027075",
  bodyNose: "0.7081",
  motorCount: "1",
  usableShare: "80",
  packEfficiency: "95",
  hoverTimeS: "24",
  hoverFm: "60",
  cruiseSpeed: "90",
  climbRate: "5",
  avionicsMass: "1.3",
  auxiliaryPower: "43",
  headwind: "0",
  reserveShare: "10",
  packPower: "600",
  structureShare: "25",
  subsystemsShare: "5",
  propulsionShare: "10",
  friction: "0.0055",
  spanEfficiency: "0.8",
  specificEnergy: "130",
  controllerEfficiency: "98",
  motorEfficiency: "95",
  propellerEfficiency: "80",
  maxLift: "1.3",
  searchReach: "20",
  searchMethod: "evolution",
  spanLimit: "3.54",
  hardwareId: "at5220-6s-380-18-16000",
  liftSystemId: "mn5008-340-18-6s",
  boomMaterial: "carbon",
  boomOuter: "25",
  boomWall: "1.4",
  sparMaterial: "carbon",
  sparOuter: "20",
  sparWall: "2",
  loadFactor: "4",
  ribMaterial: "birch",
  ribGapBody: "160",
  ribGapTip: "320",
  ribThickness: "3",
  "equipment.battery.x": "60",
  "equipment.payload.x": "-200",
  "equipment.esc0.x": "-460",
  "equipment.computer.x": "330",
  "equipment.receiver.x": "430",
  "equipment.battery.y": "0",
  "equipment.battery.z": "-48",
  "equipment.payload.y": "0",
  "equipment.payload.z": "0",
  "equipment.computer.y": "0",
  "equipment.computer.z": "0",
  "equipment.receiver.y": "0",
  "equipment.receiver.z": "0",
  "equipment.motor0.x": "-761.75",
  "equipment.motor0.y": "0",
  "equipment.motor0.z": "0",
  "equipment.esc0.y": "0",
  "equipment.esc0.z": "0",
  "equipment.lift0.x": "-251.46",
  "equipment.lift0.z": "39.9",
  "equipment.lift1.x": "579.06",
  "equipment.lift1.y": "-326.46",
  "equipment.lift1.z": "39.9",
  "equipment.lift2.x": "-251.46",
  "equipment.lift2.z": "39.9",
  "equipment.lift3.x": "579.06",
  "equipment.lift3.y": "326.46",
  "equipment.lift3.z": "39.9",
  "equipment.left.x": "239.15",
  "equipment.left.y": "-1031.9",
  "equipment.left.z": "43.56",
  "equipment.right.x": "239.15",
  "equipment.right.y": "1031.9",
  "equipment.right.z": "43.56",
  "equipment.systems.x": "1110.31",
  "equipment.systems.y": "0",
  "equipment.systems.z": "0",
  "equipment.structure.x": "81.9",
  "equipment.structure.y": "0",
  "equipment.structure.z": "0",
  equipmentSetup: "1-cargo-at5220-6s-380-18-16000-mn5008-340-18-6s",
  "equipment.computer.length": "84.8",
  "equipment.computer.width": "44",
  "equipment.computer.height": "12.4",
  "equipment.receiver.length": "46.25",
  "equipment.receiver.width": "26.6",
  "equipment.receiver.height": "14.2",
  "equipment.left.length": "29",
  "equipment.left.width": "30",
  "equipment.left.height": "13",
  "equipment.right.length": "29",
  "equipment.right.width": "30",
  "equipment.right.height": "13",
  "weight.energy": "100",
  "weight.mass": "100",
};

test("exports body, positions, propellers, motors, booms, balance, masses, products and unmodelled parts", async () => {
  const study = testStudy(TEST_DRONE);
  const file = fileOf(study);
  const { derived } = file;
  expect(derived).not.toBeNull();
  const d = derived!;

  // Body
  expect(d.body!.sectionShape).toBe("rounded-rectangle");
  expect(d.body!.interpolation).toBe("monotone-cubic-fritsch-butland");
  expect(d.body!.noseEnd).toBe("flat");
  expect(d.body!.tailEnd).toBe("flat");
  expect(d.body!.sections).toHaveLength(8);
  expect(d.body!.sections![0].xMm).toBeCloseTo(-708.1, 1);
  expect(d.body!.sections![0].widthMm).toBeCloseTo(60, 1);
  expect(d.body!.sections![0].heightMm).toBeCloseTo(80, 1);
  expect(d.body!.sections![0].cornerRadiusMm).toBeCloseTo(30, 1);
  expect(d.body!.sections![0].centreZMm).toBeCloseTo(-8, 1);
  expect(d.body!.sections![3].cornerRadiusMm).toBeCloseTo(31.5, 2);
  expect(d.body!.cuts.length).toBeGreaterThanOrEqual(40);
  expect(d.body!.tailBoom).toEqual({
    fromXMm: expect.closeTo(568.65, 1),
    toXMm: expect.closeTo(1226.38, 1),
    centreZMm: 24,
    partOf: "body",
  });
  expect(d.body!.volumeM3).toBeCloseTo(0.033575, 5);
  expect(d.body!.wettedM2).toBeCloseTo(0.8724, 3);

  // Positions
  expect(d.wing!.rootLeadingEdgeMm).toEqual([0, 0, 0]);
  expect(d.wing!.mount).toBe("mid");
  expect(d.wing!.bodySideYMm).toBeCloseTo(75, 2);
  expect(d.wing!.exposedAreaM2).toBeCloseTo(0.9173, 3);
  expect(d.wing!.centreSection).toBe("continuous");
  expect(d.wing!.quarterChordXMm).toBeCloseTo(81.9, 2);
  expect(d.wing!.incidenceDeg).toBe(0);
  expect(d.wing!.twistDeg).toBe(0);
  expect(d.wing!.tipShape).toBe("flat");

  expect(d.tailplane!.rootLeadingEdgeMm[0]).toBeCloseTo(1027.075, 2);
  expect(d.tailplane!.rootLeadingEdgeMm[2]).toBeCloseTo(24, 2);
  expect(d.tailplane!.rootZMm).toBeCloseTo(24, 2);
  expect(d.tailplane!.thicknessMm).toBeCloseTo(23.916, 2);
  expect(d.tailplane!.incidenceDeg).toBe(0);
  expect(d.tailplane!.twistDeg).toBe(0);

  expect(d.fin!.baseZMm).toBeCloseTo(52.49, 2);
  expect(d.fin!.tipZMm).toBeCloseTo(638.49, 2);
  expect(d.fin!.footZMm).toBeCloseTo(24, 2);
  expect(d.fin!.thicknessMm).toBeCloseTo(23.436, 2);
  expect(d.fin!.basis).toContain("two fins");

  // Spar and ribs
  expect(d.spar!.largestFitMm).toBeCloseTo(48.83, 1);
  // The spar stops at the body fitting on each side.
  expect(d.spar!.rightHalf[0][1]).toBeCloseTo(0.07586, 4);
  expect(d.spar!.kg).toBeCloseTo(0.50637, 4);
  expect(d.ribs!.outline).toBe("wing-section");
  expect(d.ribs!.skinAllowanceMm).toBe(0);
  expect(d.ribs!.sparHoleMm).toBe(20);
  expect(d.ribs!.sparHoleClearanceMm).toBe(0);
  expect(d.ribs!.kg).toBeCloseTo(0.46677, 4);
  expect(d.tailRibs).toHaveLength(2);
  expect(d.controls.surfaces.length).toBeGreaterThan(0);
  expect(d.ribs!.boomRibIndexes).toEqual([2, 3]);

  // Booms
  expect(d.booms).toHaveLength(2);
  for (const boom of d.booms) {
    expect(boom.wallMm).toBe(1.4);
    expect(boom.fromCentrelineMm).toBeCloseTo(326.46, 2);
    expect(boom.fromBodySideMm).toBeCloseTo(251.46, 2);
    expect(boom.lengthMm).toBeCloseTo(830.52, 2);
    expect(boom.throughWing).toBe(true);
    expect(boom.overhangMm).toBeCloseTo(27.8, 2);
    expect(boom.kg).toBeCloseTo(0.138, 3);
  }

  // Motors, propellers, products and mass meaning
  const byId = (id: string) => d.parts.find((part) => part.id === id)!;
  const motor = byId("motor0");
  expect(motor.propPitchMm).toBeCloseTo(203.2, 2);
  expect("prop" in motor && motor.prop).toEqual({
    plane: "yz",
    at: [expect.closeTo(-0.8154, 4), 0, 0],
    side: "front",
  });
  expect("shape" in motor && motor.shape).toBe("cylinder");
  expect("axis" in motor && motor.axis).toBe("x");
  expect("includesShaft" in motor && motor.includesShaft).toBe(true);
  expect(motor.kgBasis).toBe("product");
  expect(motor.kgIncludes).toEqual(["motor", "propeller"]);
  expect("product" in motor && motor.product).toBe("T-MOTOR AT5220-A 380 KV");
  expect("maker" in motor && motor.maker).toBe("T-MOTOR");

  const lift0 = byId("lift0");
  expect(lift0.propPitchMm).toBeCloseTo(154.94, 2);
  expect("prop" in lift0 && lift0.prop).toEqual({
    plane: "xy",
    at: [
      expect.closeTo(-0.25146, 4),
      expect.closeTo(-0.32646, 4),
      expect.closeTo(0.0559, 4),
    ],
    side: "top",
  });
  expect("shape" in lift0 && lift0.shape).toBe("cylinder");
  expect("axis" in lift0 && lift0.axis).toBe("z");
  expect("parkedAlong" in lift0 && lift0.parkedAlong).toBe("x");
  expect(lift0.kgBasis).toBe("product");
  expect(lift0.kgIncludes).toEqual(["motor", "propeller", "esc"]);
  expect("product" in lift0 && lift0.product).toBe("T-MOTOR MN5008 340 KV");

  const esc = byId("esc0");
  expect("product" in esc && esc.product).toBe("Hobbywing Skywalker 100A V2");
  expect("maxA" in esc && esc.maxA).toBe(100);
  expect(esc.kgBasis).toBe("product");

  const battery = byId("battery");
  expect("product" in battery && battery.product).toBe(
    "Tattu 6S 16000 mAh 30C"
  );
  expect("volts" in battery && battery.volts).toBeCloseTo(22.2, 2);
  expect("wh" in battery && battery.wh).toBeCloseTo(355.2, 2);
  expect("maxA" in battery && battery.maxA).toBe(480);
  expect(battery.kgBasis).toBe("product");

  const payload = byId("payload");
  expect("kindChosen" in payload && payload.kindChosen).toBe(false);
  expect(payload.estimated).toContain("kind");
  expect(payload.kgBasis).toBe("entered");

  const computer = byId("computer");
  expect(computer.kgBasis).toBe("budget-share");
  expect("sizeReference" in computer && computer.sizeReference).toBe(
    "Holybro Pixhawk 6C"
  );
  const receiver = byId("receiver");
  expect("sizeReference" in receiver && receiver.sizeReference).toBe(
    "FrSky X8R"
  );
  const leftServo = byId("left");
  expect(leftServo.kgBasis).toBe("budget-share");
  expect("sizeReference" in leftServo && leftServo.sizeReference).toBe(
    "Hitec HS-85MG, on its side"
  );
  expect(
    "massPointOnly" in byId("systems") && byId("systems").massPointOnly
  ).toBe(true);
  expect(
    "massPointOnly" in byId("structure") && byId("structure").massPointOnly
  ).toBe(true);

  expect(d.products).toEqual({
    cruiseMotor: { maker: "T-MOTOR", name: "AT5220-A 380 KV" },
    cruisePropeller: { maker: "APC", name: "18×8E" },
    cruiseEsc: { maker: "Hobbywing", name: "Skywalker 100A V2" },
    battery: { maker: "Tattu", name: "6S 16000 mAh 30C" },
    liftMotor: { maker: "T-MOTOR", name: "MN5008 340 KV" },
    liftPropeller: { maker: "T-MOTOR", name: "P18×6.1" },
    liftEsc: { maker: "T-MOTOR", name: "AIR 40A" },
  });

  // Mounts, clearances, conflicts, extents, materials
  expect(d.mounts.cruiseMotor).toEqual({ offsetFromNoseCentreMm: [0, 8] });
  expect(d.clearancesMm!.liftPropeller!.wing).toBeCloseTo(22.86, 1);
  expect(d.clearancesMm!.liftPropeller!.body).toBeCloseTo(22.86, 1);
  expect(d.clearancesMm!.liftPropeller!.tail).toBeCloseTo(219.4, 1);
  expect(d.conflicts).toHaveLength(2);
  expect(d.conflicts[0].between).toEqual(["spar", "boom"]);
  expect(d.conflicts[0].at[0]).toBeCloseTo(0.0819, 4);
  expect(d.extents.airframeMin[2]).toBeCloseTo(-0.1, 4);
  expect(d.extents.min[2]).toBeCloseTo(-0.2286, 4);
  expect(d.extents.min[0]).toBeCloseTo(-0.8154, 4);
  expect(d.material).toBe("carbon fibre");
  expect(d.materialSetsMass).toBe(false);
  expect(d.materials.carbon).toMatchObject({
    densityKgM3: 1600,
    modulusGpa: 70,
    strengthMpa: 570,
  });
  expect(d.materials.birch).toMatchObject({ densityKgM3: 720 });

  // Mass, balance and inertia
  expect(d.massKg!.takeoff).toBeCloseTo(8.126, 3);
  expect(d.massKg!.landing).toBeCloseTo(8.126, 3);
  expect(d.massKg!.groups.structure).toBeCloseTo(2.031, 3);
  expect(d.massKg!.structureKnownKg).toBeCloseTo(1.366, 3);
  expect(d.massKg!.structureLeftKg).toBeCloseTo(0.665, 3);
  expect(d.balance.cgMm.launch![0]).toBeCloseTo(68.96, 1);
  expect(d.balance.cgMm.launch![2]).toBeCloseTo(-7.41, 1);
  expect(d.balance.cgMm.landing![0]).toBeCloseTo(68.96, 1);
  expect(d.balance.cgLimitsMm).toEqual([
    expect.closeTo(55.72, 1),
    expect.closeTo(125.57, 1),
  ]);
  expect(d.balance.neutralPointXMm).toBeCloseTo(158.3, 1);
  expect(d.balance.staticMarginPct.launch).toBeCloseTo(27.3, 1);
  expect(d.balance.tailVolume.horizontal).toBeCloseTo(0.5, 2);
  expect(d.balance.tailVolume.vertical).toBeCloseTo(0.04, 3);
  expect(d.inertiaKgM2!.roll).toBeCloseTo(1.1174, 3);
  expect(d.inertiaKgM2!.pitch).toBeCloseTo(1.4565, 3);
  expect(d.inertiaKgM2!.yaw).toBeCloseTo(2.5232, 3);
  expect(d.inertiaKgM2!.rollYaw).toBeCloseTo(0.0393, 3);

  // Unmodelled list and export-import round-trip
  expect(d.notModelled).toContain("body skin thickness");
  expect(d.notModelled).toContain("formers and bulkheads");
  expect(d.notModelled).toContain("hatches and access openings");
  expect(d.notModelled).toContain("landing gear");
  expect(await readStudyFile(JSON.stringify(file))).toEqual(study);
});

test("an unresolved draft exports null for unavailable values without failing", () => {
  const study = testStudy({ layout: "conventional", span: "2" });
  const { derived } = fileOf(study);
  expect(derived).not.toBeNull();
  const d = derived!;

  expect(d.massKg).toBeNull();
  expect(d.balance.cgMm).toEqual({ launch: null, landing: null });
  expect(d.balance.cgLimitsMm).toBeNull();
  expect(d.balance.neutralPointXMm).toBeNull();
  expect(d.balance.staticMarginPct).toEqual({ launch: null, landing: null });
  expect(d.balance.tailVolume).toEqual({ horizontal: null, vertical: null });
  expect(d.inertiaKgM2).toBeNull();
  expect(d.products).toEqual({
    cruiseMotor: null,
    cruisePropeller: null,
    cruiseEsc: null,
    battery: null,
  });
  expect(d.clearancesMm).toEqual({ liftPropeller: null });
  expect(d.body!.sectionShape).toBe("ellipse");
  expect(d.body!.sections).toBeNull();
  expect(d.body!.cuts.length).toBeGreaterThanOrEqual(40);
  const motor = d.parts.find(({ kind }) => kind === "motor")!;
  expect(motor.kg).toBeNull();
  expect(motor.kgBasis).toBeNull();
  expect(motor.propPitchMm).toBeNull();
  expect(motor.estimated).toEqual(
    expect.arrayContaining(["at", "sizeMm", "propDiameterMm", "prop"])
  );
});

test("a flying wing without a body exports null for absent body and tail surfaces", () => {
  const { derived } = fileOf(testStudy(FLYING_WING));
  expect(derived).not.toBeNull();
  const d = derived!;

  expect(d.body).toBeNull();
  expect(d.tailplane).toBeNull();
  expect(d.fin).toBeNull();
  expect(d.wing!.mount).toBeNull();
  expect(d.wing!.bodySideYMm).toBeNull();
  expect(d.booms).toEqual([]);
  expect(d.mounts.cruiseMotor).toBeNull();
  expect(d.clearancesMm).toEqual({ liftPropeller: null });
  expect(d.balance.tailVolume).toEqual({ horizontal: null, vertical: null });
  expect(d.balance.neutralPointXMm).not.toBeNull();
  expect(d.massKg!.takeoff).toBeGreaterThan(d.massKg!.landing);
});

test("a study with no layout has nothing drawn", () => {
  expect(fileOf(testStudy()).derived).toBeNull();
});

test.each(["mission", "equipment", "revisions", "json"])(
  "the %s step offers the file",
  async (step) => {
    renderDrones(`/${step}`, testStudy(FLYING_WING));
    expect(
      await screen.findByRole("button", { name: "Download JSON" })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View JSON" })).toHaveAttribute(
      "href",
      expect.stringMatching(/\/json$/)
    );
  }
);

test("the download holds an edit as soon as it is made", async () => {
  const user = userEvent.setup();
  const save = vi.spyOn(downloads, "downloadJson").mockImplementation(() => {});
  renderDrones("/design", testStudy(FLYING_WING));
  await openSection("Wing");
  const span = await screen.findByRole("textbox", { name: /^Span/ });
  await user.clear(span);
  await user.type(span, "3.2");
  await user.click(screen.getByRole("button", { name: "Download JSON" }));

  const [filename, value] = save.mock.calls[0];
  const { study, derived } = value as ReturnType<typeof studyFile>;
  expect(filename).toBe("Test study.json");
  expect(study.draft.choices.span).toBe("3.2");
  expect(derived!.geometry.spanM).toBe(3.2);
});

test("the page shows the whole file and copies it", async () => {
  const user = userEvent.setup();
  const save = vi.spyOn(downloads, "downloadJson").mockImplementation(() => {});
  renderDrones("/json", testStudy(FLYING_WING));
  expect(
    await screen.findByRole("heading", { level: 1, name: "Study file" })
  ).toBeVisible();
  expect(screen.getByText('"derived":')).toBeVisible();

  await user.click(screen.getByRole("button", { name: "Copy" }));
  await waitFor(() => expect(screen.getByText("Copied")).toBeInTheDocument());
  await user.click(screen.getByRole("button", { name: "Download file" }));
  const copied = JSON.parse(await navigator.clipboard.readText());
  expect(copied).toEqual(save.mock.calls[0][1]);
  expect(await readStudyFile(JSON.stringify(copied))).toEqual(
    expect.objectContaining({ name: "Test study" })
  );
});
