import { toText } from "../model/fields";
import type { MassItem } from "../model/sizing";
import { ShareMap } from "./ShareMap";

const KINDS = {
  Payload: "bg-chart-green",
  Energy: "bg-chart-amber",
  Airframe: "bg-chart-blue",
  Power: "bg-chart-purple",
  Systems: "bg-ink-muted",
};

const KIND_OF: Partial<Record<string, keyof typeof KINDS>> = {
  Payload: "Payload",
  Battery: "Energy",
  Fuel: "Energy",
  "Lift battery": "Energy",
  Structure: "Airframe",
  Propulsion: "Power",
  "Lift rotors": "Power",
};

/** Each part of the takeoff mass by its share, then as figures. */
export function MassFigure({ items }: { items: MassItem[] }) {
  const total = items.reduce((sum, { kg }) => sum + kg, 0);
  const sorted = [...items].sort((a, b) => b.kg - a.kg);
  return (
    <section>
      <h2 className="m-0 mb-3 text-lead font-semibold text-ink">
        Where the mass goes
      </h2>
      <ShareMap
        label={`Share of the takeoff mass. The largest is ${sorted[0].label.toLowerCase()} at ${Math.round((sorted[0].kg / total) * 100)}%.`}
        kinds={KINDS}
        shares={items.map(({ label, kg }) => ({
          label,
          value: kg,
          kind: KIND_OF[label] ?? "Systems",
        }))}
      />
      <dl className="m-0 mt-4 grid max-w-[860px] gap-x-10 text-copy sm:grid-cols-2">
        {sorted.map(({ label, kg }) => (
          <div
            key={label}
            className="flex justify-between gap-3 border-b border-studio-rule py-2"
          >
            <dt className="text-ink-body">{label}</dt>
            <dd className="m-0 whitespace-nowrap font-medium text-ink">
              {toText(kg, 2)} kg
              <span className="ml-3 inline-block w-[42px] text-right font-normal text-ink-muted">
                {Math.round((kg / total) * 100)}%
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
