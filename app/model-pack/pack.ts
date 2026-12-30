import { ENGINES } from "../src/drones/model/engine";
import { ENGINE_SHAPES, engineBox } from "../src/drones/model/engineShape";
import {
  manifestSchema,
  PACK_FORMAT,
  PACK_VERSION,
  type ModelEntry,
  type PackManifest,
} from "../src/drones/library/manifest";
import autopilots from "./catalogue/autopilots.json";
import batteries from "./catalogue/batteries.json";
import motors from "./catalogue/motors.json";
import projectPropellers from "./catalogue/propellers.json";
import servos from "./catalogue/servos.json";
import { autopilot, autopilotNotes, type Autopilot } from "./autopilots";
import { battery, batteryNotes, type Battery } from "./batteries";
import { engine } from "./engines";
import { motor, motorNotes, type Motor } from "./motors";
import {
  bladeOf,
  MM_PER_INCH,
  propeller,
  propellerFile,
  propellerNotes,
  type Propeller,
} from "./propellers";
import { servo, servoNotes, type Servo } from "./servos";
import type { Solid } from "./solids";

/** A model to write, and how to make it. */
export interface Product extends ModelEntry {
  make: () => Solid;
}

/** A catalogued product without a model, and why. */
export interface Missing {
  id: string;
  category: ModelEntry["category"];
  name: string;
  reason: string;
}

/** Raise when a model of the same product changes shape. */
const REVISION = 1;
const NO_SIZE = "The maker does not publish every overall dimension.";

function engines(): Product[] {
  return ENGINES.map(({ id, name, kg, source }) => {
    const shape = ENGINE_SHAPES[id];
    return {
      id,
      revision: REVISION,
      category: "engine",
      name,
      maker: "DLE",
      file: `engines/${id}.glb`,
      sizeMm: engineBox(shape),
      massG: Math.round(kg * 1000),
      sources: [source, ...shape.drawings],
      notes: [
        `Scaled off the drawing: ${shape.scaled.toLowerCase()}.`,
        "The mass includes the exhaust and ignition, which are not drawn.",
        "Fins, bolts and the propeller washer are drawn to look right.",
      ],
      specs: { shaftToTopMm: shape.above, shaftToBottomMm: shape.below },
      make: () => engine(id),
    };
  });
}

/** The largest propeller DLE lists for each engine. It names no make. */
function enginePropellers(): Propeller[] {
  const rows = ENGINES.map(({ propDiameterMm, propPitchMm, source }): Propeller => {
    const [d, p] = [propDiameterMm, propPitchMm].map((mm) =>
      Number((mm / MM_PER_INCH).toFixed(3))
    );
    return {
      id: `generic-engine-${d}x${p}`,
      manufacturer: "Generic",
      series: "Engine",
      name: `Engine propeller ${d}x${p}`,
      diameterIn: d,
      pitchIn: p,
      bladeCount: 2,
      weightG: null,
      rotation: null,
      productUrl: source,
    };
  });
  return [...new Map(rows.map((row) => [row.id, row])).values()];
}

function propellers(databank: Propeller[]): Product[] {
  const known = new Map(
    [...(projectPropellers as Propeller[]), ...enginePropellers(), ...databank].map(
      (row) => [row.id, row]
    )
  );
  return [...known.values()].map((row) => ({
    id: row.id,
    revision: REVISION,
    category: "propeller",
    name: row.name,
    maker: row.manufacturer,
    file: propellerFile(row),
    sizeMm: null,
    diameterMm: row.diameterIn * MM_PER_INCH,
    massG: row.weightG,
    sources: [row.productUrl],
    notes: propellerNotes(row),
    specs: {
      pitchIn: row.pitchIn,
      blades: row.bladeCount,
      rotation: row.rotation?.join(", ") ?? null,
      outline: bladeOf(row).measured ? "measured" : "borrowed",
    },
    make: () => propeller(row),
  }));
}

const [pattern] = servos as Servo[];

/** Everything in the pack, and what has no model. */
export function products(databank: Propeller[] = []) {
  const made: Product[] = [
    ...engines(),
    ...(motors as Motor[]).map((row): Product => ({
      id: row.id,
      revision: REVISION,
      category: "motor",
      name: row.name,
      maker: row.maker,
      file: `motors/${row.id}.glb`,
      sizeMm: [row.lengthMm, row.diameterMm, row.diameterMm],
      massG: row.massG,
      sources: [row.source],
      notes: [...row.notes, ...motorNotes(row)],
      specs: { slots: row.slots, poles: row.poles, shaftMm: row.shaftMm.outer },
      make: () => motor(row),
    })),
    ...propellers(databank),
  ];
  const missing: Missing[] = [];
  for (const row of autopilots as Autopilot[]) {
    if (!autopilot(row)) {
      missing.push({ id: row.id, category: "autopilot", name: `${row.maker} ${row.name}`, reason: NO_SIZE });
      continue;
    }
    const holes = row.mountingHoles;
    made.push({
      id: row.id,
      revision: REVISION,
      category: "autopilot",
      name: row.name,
      maker: row.maker,
      form: row.form,
      file: `autopilots/${row.id}.glb`,
      sizeMm: row.sizeMm as [number, number, number],
      massG: row.massG,
      sources: row.source,
      notes: autopilotNotes(row),
      specs: {
        holeSpacingMm: holes && `${holes.alongMm} × ${holes.acrossMm}`,
        holeDiameterMm: holes?.diameterMm ?? null,
        holeThread: holes?.thread ?? null,
      },
      make: () => autopilot(row)!,
    });
  }
  for (const row of servos as Servo[]) {
    const [length, width, height] = row.caseMm;
    made.push({
      id: row.id,
      revision: REVISION,
      category: "servo",
      name: row.name,
      maker: row.maker,
      file: `servos/${row.id}.glb`,
      sizeMm: [length, height, width],
      massG: row.massG,
      sources: row.sources,
      notes: servoNotes(row, pattern),
      specs: {
        tabLengthMm: row.tabs?.overallMm ?? null,
        shaftFromCaseEndMm: row.output.fromCaseEndMm,
        hornTopMm: row.horn?.topMm ?? null,
        spline: row.output.spline,
      },
      make: () => servo(row, pattern),
    });
  }
  for (const row of batteries as unknown as Battery[])
    made.push({
      id: row.id,
      revision: REVISION,
      category: "battery",
      name: row.name,
      maker: row.maker,
      file: `batteries/${row.id}.glb`,
      sizeMm: row.sizeMm,
      massG: row.massG,
      sources: [row.source],
      notes: batteryNotes(row),
      specs: {
        chemistry: row.chemistry,
        cells: row.cells,
        parallel: row.parallel,
        capacityMah: row.capacityMah,
        nominalV: row.nominalV,
        ratingC: row.ratingC,
        continuousA: row.continuousA,
        pulseA: row.pulseA,
        connector: row.connector,
      },
      make: () => battery(row),
    });
  return { made, missing };
}

/** The list of models as the app reads it, without the functions. */
export const manifestOf = (made: Product[]): PackManifest =>
  manifestSchema.parse({
    format: PACK_FORMAT,
    version: PACK_VERSION,
    models: made,
  });
