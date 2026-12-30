import { LIFT_SYSTEMS } from "../src/drones/model/liftSystem";
import { ENGINES } from "../src/drones/model/engine";
import { HARDWARE } from "../src/drones/model/hardware";
import { productsFor } from "../src/drones/library/productModels";
import type { ModelEntry } from "../src/drones/library/manifest";
import type { Missing, Product } from "./pack";

const TITLES: Record<ModelEntry["category"], string> = {
  engine: "Engines",
  motor: "Motors",
  propeller: "Propellers",
  autopilot: "Autopilots",
  servo: "Servos",
  battery: "Batteries",
};

/** Every product the app can choose, with the model it asks for. */
export function chosenProducts() {
  return [
    ...ENGINES.map(({ id, name }) => ({ name, ...productsFor.engine(id) })),
    ...HARDWARE.flatMap((kit) => {
      const found = productsFor.hardware(kit);
      return [
        { name: kit.motor.name, body: found.motor, propeller: undefined },
        { name: kit.prop.name, body: undefined, propeller: found.propeller },
        { name: kit.battery.name, body: found.battery, propeller: undefined },
      ];
    }),
    ...LIFT_SYSTEMS.map((lift) => ({ name: lift.name, ...productsFor.lift(lift) })),
  ];
}

/** The coverage report, as Markdown. */
export function coverage(made: Product[], missing: Missing[]) {
  const lines = [
    "# Model coverage",
    "",
    "Written by `bun model-pack/build.ts`. A blank mass is not published.",
    "",
    "| Category | Products | With a model | Files |",
    "| --- | --- | --- | --- |",
  ];
  const categories = Object.keys(TITLES) as ModelEntry["category"][];
  for (const category of categories) {
    const rows = made.filter((row) => row.category === category);
    const gone = missing.filter((row) => row.category === category);
    const files = new Set(rows.map(({ file }) => file)).size;
    lines.push(
      `| ${TITLES[category]} | ${rows.length + gone.length} | ${rows.length} | ${files} |`
    );
  }
  for (const category of categories) {
    if (category === "propeller") continue;
    lines.push("", `## ${TITLES[category]}`, "", "| ID | Product | Size, mm | Mass, g | Source |", "| --- | --- | --- | --- | --- |");
    for (const row of made.filter((item) => item.category === category))
      lines.push(
        `| ${row.id} | ${row.maker} ${row.name}${row.form ? `, ${row.form}` : ""} | ${row.sizeMm!.join(" × ")} | ${row.massG ?? ""} | [link](${row.sources[0]}) |`
      );
  }
  const props = made.filter(({ category }) => category === "propeller");
  lines.push("", "## Propellers", "", "| Maker | Blade outline | Products |", "| --- | --- | --- |");
  const groups = new Map<string, Product[]>();
  for (const row of props) {
    const key = `${row.maker} | ${row.specs.outline === "measured" ? "Measured for the series" : "Borrowed from another propeller"}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  for (const [key, rows] of [...groups].sort()) {
    const [maker, outline] = key.split(" | ");
    lines.push(`| ${maker} | ${outline} | ${rows.length} |`);
  }
  lines.push("", "## Without a model", "", "| ID | Product | Reason |", "| --- | --- | --- |");
  for (const { id, name, reason } of missing) lines.push(`| ${id} | ${name} | ${reason} |`);
  return lines.join("\n") + "\n";
}
