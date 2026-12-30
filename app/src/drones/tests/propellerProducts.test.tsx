import { screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { propellerCatalog } from "../../data/propellerCatalog";
import { createStudy } from "../model/study";
import { LIFT_SYSTEMS } from "../model/liftSystem";
import { HARDWARE } from "../model/hardware";
import { matchPropellers, propellerTargets } from "../model/propellerProducts";
import { setStudyStore } from "../storage/studyStore";
import { FLYING_WING } from "./fixtures";
import { renderDrones, testStudy } from "./renderDrones";

afterEach(() => setStudyStore(null));

const products = await propellerCatalog();

test("a petrol pusher uses gas products and screens published speed limits", () => {
  const { draft } = createStudy("Survey", {
    propulsionType: "reciprocating",
    engineId: "dle55ra",
    engineMount: "pusher",
  });
  const [target] = propellerTargets(draft);
  const [{ product }] = matchPropellers(target, products);
  expect(product.name).toBe("Xoar PJA-P 23x10");
  expect(
    matchPropellers(target, [
      { ...product, maxRpm: 8499 },
      { ...product, propulsion: ["electric"] },
      { ...product, configuration: "tractor" },
      { ...product, pitchIn: 8 },
    ])
  ).toEqual([]);
  draft.provisional.push("engineId");
  expect(propellerTargets(draft)).toEqual([]);
});

test("VTOL matches the lift pair and documented cruise product independently", () => {
  const lift = LIFT_SYSTEMS.find((x) => x.id === "mn5008-340-18-6s")!;
  const kit = HARDWARE.find((x) => x.prop.source.endsWith("/18x8e/"))!;
  const { draft } = createStudy("Survey", {
    launch: "vtol",
    lift: "separate",
    liftSystemId: lift.id,
    hardwareId: kit.id,
    motorCount: "2",
  });
  const [pair, cruise] = propellerTargets(draft);
  expect(matchPropellers(pair, products)[0]).toMatchObject({
    product: { name: "T-Motor P18x6.1 Prop" },
  });
  expect(matchPropellers(cruise, products)[0]).toMatchObject({
    documented: true,
    product: { name: "APC 18x8E" },
  });
  draft.provisional.push("liftSystemId", "hardwareId");
  expect(propellerTargets(draft)).toEqual([]);
});

test("Equipment shows matched catalogue propellers for a confirmed petrol pusher", async () => {
  const study = testStudy({
    ...FLYING_WING,
    propulsionType: "reciprocating",
    engineId: "dle55ra",
    engineMount: "pusher",
  });
  renderDrones("/equipment", study);
  const link = await screen.findByRole(
    "link",
    { name: "Xoar PJA-P 23x10" },
    { timeout: 5000 }
  );
  expect(link).toHaveAttribute("href", expect.stringContaining("xoarintl.com"));
  expect(screen.getByText(/Cruise · pusher · 23 × 10″/)).toBeInTheDocument();
});
