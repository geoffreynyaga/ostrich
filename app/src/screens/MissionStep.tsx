import { PAGE_BUTTON } from "../components/pageButton";
import { EntryRow, type RowSpec } from "../components/sheet/EntryRow";
import { MissionFigure } from "../containers/mission/MissionFigure";
import { OBSTACLE_HEIGHTS_FT } from "../domain/missionStart";
import { missionSchema, type Mission } from "./createProjectSchema";

const FIELDS: [field: keyof Mission, spec: RowSpec][] = [
  ["range", { label: "Range", unit: "km", body: "Distance flown without refuelling." }],
  ["altitude", { label: "Cruise altitude", unit: "ft", body: "Height above sea level at cruise." }],
  ["takeoffRun", { label: "Takeoff run", unit: "ft", body: "Longest ground run you accept before the wheels leave the runway." }],
  ["pax", { label: "Passengers", body: "Passengers carried, not counting crew." }],
  ["crew", { label: "Crew", body: "Flight crew. At least one." }],
  ["payloadLb", { label: "Cargo", unit: "lb", body: "Load carried besides people and their fuel." }],
];

const OBSTACLE: RowSpec = {
  label: "Obstacle height",
  unit: "ft",
  body: "Height to clear at the end of the takeoff distance. 50 ft for general aviation and military aircraft, 35 ft for commercial transports.",
  cite: "Gudmundsson §17.3.6",
  options: OBSTACLE_HEIGHTS_FT.map((height) => ({
    value: String(height),
    label: String(height),
  })),
};

/** The flight the aircraft is sized for, set on a drawing or typed. */
export function MissionStep({
  name,
  mission,
  obstacleFt,
  onChange,
  onObstacle,
  onBack,
  onCreate,
}: {
  name: string;
  mission: Mission;
  obstacleFt: number;
  onChange: (field: keyof Mission, value: string) => void;
  onObstacle: (feet: number) => void;
  onBack: () => void;
  onCreate: () => void;
}) {
  const { error } = missionSchema.safeParse(mission);
  const fault = (field: keyof Mission) =>
    error?.issues.find(({ path }) => path[0] === field)?.message ?? null;
  const drawn = !fault("range") && !fault("altitude") && !fault("takeoffRun");

  return (
    <>
      <h1 className="m-0 text-[clamp(34px,4vw,44px)] font-semibold leading-[1.05] tracking-[-0.03em]">
        What will {name} fly?
      </h1>
      <p className="m-0 pb-6 pt-3 text-ink-body">
        Drag the aircraft, the pin or the end of the takeoff run, or type a
        value.
      </p>
      <div className="grid items-start gap-3 lg:grid-cols-[1fr_312px]">
        {drawn ? (
          <MissionFigure
            rangeKm={Number(mission.range)}
            altitudeFt={Number(mission.altitude)}
            runway={{
              runFt: Number(mission.takeoffRun),
              obstacleFt,
              onRun: (feet) => onChange("takeoffRun", String(feet)),
            }}
            onRange={(km) => onChange("range", String(km))}
            onAltitude={(feet) => onChange("altitude", String(feet))}
          />
        ) : (
          <p className="m-0">Correct the entries to see the flight.</p>
        )}
        <form
          aria-label="Mission"
          onSubmit={(event) => event.preventDefault()}
          className="rounded-lg bg-studio-panel py-3 text-copy"
        >
          {FIELDS.slice(0, 3).map(([field, spec]) => (
            <EntryRow
              key={field}
              id={`mission-${field}`}
              spec={spec}
              value={mission[field]}
              error={fault(field)}
              onChange={(raw) => onChange(field, raw)}
            />
          ))}
          <EntryRow
            id="mission-obstacle"
            spec={OBSTACLE}
            value={String(obstacleFt)}
            onChange={(raw) => onObstacle(Number(raw))}
          />
          {FIELDS.slice(3).map(([field, spec]) => (
            <EntryRow
              key={field}
              id={`mission-${field}`}
              spec={spec}
              value={mission[field]}
              error={fault(field)}
              onChange={(raw) => onChange(field, raw)}
            />
          ))}
        </form>
      </div>
      <footer className="mt-6 flex flex-wrap items-center gap-3 py-4">
        <button type="button" onClick={onBack} className={PAGE_BUTTON.quiet}>
          Change the category
        </button>
        <button
          type="button"
          disabled={Boolean(error)}
          onClick={onCreate}
          className={PAGE_BUTTON.ink}
        >
          Create aircraft
        </button>
      </footer>
    </>
  );
}
