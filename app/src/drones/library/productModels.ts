import type { Hardware } from "../model/hardware";
import { ENGINES } from "../model/engine";
import { MM_PER_INCH, type LiftSystem } from "../model/liftSystem";

/** Catalogue IDs of the models that stand for one part. */
export interface PartModels {
  body?: string;
  propeller?: string;
}

/** Motors by how their kit or lift ID starts. */
const MOTORS: Record<string, string> = {
  x2820: "sunnysky-x2820",
  at3520: "tmotor-at3520-long-shaft",
  at4130: "tmotor-at4130-long-shaft",
  at5220: "tmotor-at5220-a",
  at7215: "tmotor-at7215-long-shaft",
  at8020: "tmotor-at8020",
  at8025: "tmotor-at8025",
  mn3508: "tmotor-mn3508",
  mn4006: "tmotor-mn4006",
  mn5008: "tmotor-mn5008",
  mn601: "tmotor-mn601-s",
  u10ii: "tmotor-u10-ii",
  vl5009: "tmotor-vl5009",
  vl6011: "tmotor-vl6011",
  vl6013: "tmotor-vl6013",
  vl1028: "tmotor-vl1028",
  vl1032: "tmotor-vl1032",
  vl1035: "tmotor-vl1035",
  vl1040: "tmotor-vl1040",
};

const PROPELLERS: Record<string, string> = {
  "APC 11×5.5E": "apc-lp11055e",
  "APC 12×6E": "apc-lp12060e",
  "APC 14×7E": "apc-lp14070e",
  "APC 16×8E": "apc-lp16080e",
  "APC 18×8E": "apc-lp18080e",
  "APC 19×10E": "apc-lp19010e",
  "T-MOTOR AMZ 23×10": "tmotor-amz23x10",
  "T-MOTOR AMZ 24×10": "tmotor-amz24x10",
  "T-MOTOR P13×4.4": "tmotor-polish-carbon-fiber-13x4-4-prop",
  "T-MOTOR P14×4.8": "tmotor-polish-carbon-fiber-14x4-8-prop",
  "T-MOTOR P15×5": "tmotor-polish-carbon-fiber-15x5-prop",
  "T-MOTOR P18×6.1": "tmotor-polish-carbon-fiber-18x6-1-prop",
  "T-MOTOR P21×6.3": "tmotor-polish-carbon-fiber-21x6-3-prop",
  "T-MOTOR DZ17×6.2": "tmotor-dz17x6-2",
  "T-MOTOR G28×9.2": "tmotor-g28x9-2-prop-2pcs-1pair-glossy-carbon-fiber",
  "T-MOTOR G30×10.5": "tmotor-g30x10-5-prop-2pcs-1pair-glossy-carbon-fiber",
  "T-MOTOR PL32×11": "tmotor-pl32x11",
  "T-MOTOR VZ22×7.4": "tmotor-vz22-7-4-carbon-fiber-vtol-propeller",
  "T-MOTOR VZ29×11": "tmotor-vz29-11-carbon-fiber-vtol-propeller",
  "T-MOTOR VZ32×12": "tmotor-vz32-12-carbon-fiber-vtol-propeller",
};

/** One module of each pack, by battery ID. */
const BATTERIES: Record<string, string> = {
  "4s-3700": "tattu-4s-3700-45c",
  "4s-5200": "tattu-4s-5200-35c",
  "4s-16000": "tattu-4s-16000-30c-r1",
  "4s-16000-1s2p": "tattu-4s-16000-30c-r2",
  "6s-8000": "tattu-6s-8000-25c",
  "6s-8000-1s2p": "tattu-6s-8000-25c",
  "6s-16000": "tattu-6s-16000-30c",
  "6s-30000": "tattu-6s-30000-25c",
  "6s-30000-1s2p": "tattu-6s-30000-25c",
  "12s-8000-2s1p": "tattu-6s-8000-25c",
  "12s-16000": "tattu-plus-12s-16000-15c",
  "12s-22000": "tattu-plus-12s-22000-25c",
  "12s-22000-1s2p": "tattu-plus-12s-22000-25c",
  "12s-22000-1s5p": "tattu-plus-12s-22000-25c",
  "12s-30000-2s1p": "tattu-6s-30000-25c",
  "14s-22000": "tattu-pro-14s-22000-25c",
  "14s-22000-1s2p": "tattu-pro-14s-22000-25c",
  "14s-22000-1s5p": "tattu-pro-14s-22000-25c",
};

const family = (id: string) => id.split("-")[0];

/** The models of what a study has chosen. */
export const productsFor = {
  engine(id: string): PartModels {
    const { propDiameterMm, propPitchMm } = ENGINES.find(
      (engine) => engine.id === id
    )!;
    const [diameter, pitch] = [propDiameterMm, propPitchMm].map((mm) =>
      Number((mm / MM_PER_INCH).toFixed(3))
    );
    return { body: id, propeller: `generic-engine-${diameter}x${pitch}` };
  },
  hardware: ({ id, prop, battery }: Hardware) => ({
    motor: MOTORS[family(id)],
    propeller: PROPELLERS[prop.name],
    battery: BATTERIES[battery.id],
  }),
  battery: (id: string) => BATTERIES[id],
  lift: ({ id, sources }: LiftSystem): PartModels => ({
    body: MOTORS[family(id)],
    propeller: PROPELLERS[sources[1].name],
  }),
};

/** What stands in for a part until a product is chosen for it. */
export const REFERENCE_MODELS: Record<string, string> = {
  computer: "holybro-pixhawk-6c",
  servo: "hitec-hs-85mg",
};
