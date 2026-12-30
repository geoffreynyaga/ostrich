import { M_PER_FT } from "../../domain/constants";
import type { PropellerProduct } from "../../data/propellerCatalog";
import { selectedEngine } from "./engine";
import { readChoice } from "./fields";
import { selectedHardware } from "./hardware";
import { selectedLift, tiltsFront } from "./liftSystem";

import {
  asksDrivePlace,
  asksMount,
  DRIVE_PLACE,
  drivePlaceOf,
  motorCount,
  mountField,
  powerConflict,
  pushes,
} from "./powerSystem";
import { PROPULSION_TYPE } from "./sizingFields";
import type { Draft } from "./study";

export const MM_PER_INCH = (M_PER_FT * 1000) / 12;

interface Target {
  role: string;
  configuration: "pair" | "tractor" | "pusher";
  propDiameterMm: number;
  propPitchMm: number;
  source?: string;
  rpm?: number;
}

export function propellerTargets(draft: Draft) {
  const targets: Target[] = [];
  const lift = selectedLift(draft);
  if (lift)
    targets.push({
      ...lift,
      role: tiltsFront(draft) ? "Rear lift" : "Lift",
      configuration: "pair",
      source: lift.sources[1].url,
    });
  const power = readChoice(draft, PROPULSION_TYPE);
  const engine = power === "reciprocating" ? selectedEngine(draft) : null;
  const kit = power === "battery" ? selectedHardware(draft) : null;
  const drive = engine ?? kit;
  if (
    !drive ||
    powerConflict(draft) ||
    (asksMount(draft) && !readChoice(draft, mountField(draft))) ||
    (asksDrivePlace(draft) && !readChoice(draft, DRIVE_PLACE))
  )
    return targets;
  const rear = drivePlaceOf(draft) === "rear";
  const add = (role: string, configuration: Target["configuration"]) =>
    targets.push({
      role,
      configuration,
      propDiameterMm: drive.propDiameterMm,
      propPitchMm: drive.propPitchMm,
      source: kit?.prop.source,
      rpm: engine?.rpm,
    });
  if (pushes(draft) && motorCount(draft) === 3) {
    add("Centre motor", "pusher");
    add("Wing motors", "tractor");
  } else
    add(
      tiltsFront(draft) ? "Tilting front motors" : "Cruise",
      rear || pushes(draft) ? "pusher" : "tractor"
    );
  return targets;
}

export function matchPropellers(target: Target, products: PropellerProduct[]) {
  return products
    .filter(
      (p) =>
        p.configuration === target.configuration &&
        p.propulsion?.includes(target.rpm === undefined ? "electric" : "gas") &&
        p.diameterIn !== null &&
        Math.abs(p.diameterIn * MM_PER_INCH - target.propDiameterMm) < 1e-8 &&
        p.pitchIn !== null &&
        Math.abs(p.pitchIn * MM_PER_INCH - target.propPitchMm) < 1e-8 &&
        (p.bladeCount === null || p.bladeCount === 2) &&
        (target.rpm === undefined ||
          p.maxRpm === null ||
          p.maxRpm >= target.rpm) &&
        (target.configuration !== "pair" ||
          (p.rotation?.includes("CW") && p.rotation.includes("CCW"))) &&
        !/\b(DJI|Inspire|Phantom|Mavic)\b/i.test(p.name)
    )
    .map((product) => ({
      product,
      documented: product.productUrl === target.source,
    }))
    .sort(
      (a, b) =>
        Number(b.documented) - Number(a.documented) ||
        Number(b.product.maxRpm !== null) - Number(a.product.maxRpm !== null) ||
        Number(b.product.weightG !== null) -
          Number(a.product.weightG !== null) ||
        a.product.name.localeCompare(b.product.name)
    );
}
