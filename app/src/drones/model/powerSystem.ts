import { z } from "zod";
import { selectedHardware } from "./hardware";
import { LIFT_ROTORS, tiltsFront } from "./liftSystem";
import type { Draft } from "./study";
import { PACK_POWER } from "./energyFields";
import {
  PROPULSION_SHARE,
  sizingGroupsFor,
  SPECIFIC_ENERGY,
} from "./sizingFields";
import {
  clearChoice,
  readChoice,
  writeChoices,
  type ChoiceField,
  type FieldSpec,
} from "./fields";
import { LIFT_SIDE, TAIL } from "./layoutFields";
import { onBooms, tailOf } from "./tail";
import {
  ENGINE_MOUNT,
  isPetrol,
  petrolBatteryFields,
  selectedEngine,
  selectedLiftBattery,
} from "./engine";

export const counts = ["1", "2", "3", "4"] as const;
const countSchema = z.enum(counts);
/** Motors that push in cruise. A tilting front pair takes their place. */
export const motorCount = (draft: Draft) => {
  if (tiltsFront(draft)) return LIFT_ROTORS / 2;
  if (isPetrol(draft)) return 1;
  const usual = onBooms(draft) ? "1" : "2";
  return Number(countSchema.safeParse(draft.choices.motorCount).data ?? usual);
};

export type DrivePlace = "wing" | "front" | "rear";
/** Where a pair of cruise motors goes when two booms carry the tail. */
export const DRIVE_PLACE: ChoiceField = {
  id: "drivePlace",
  kind: "choice",
  step: "equipment",
  label: "Motor position",
  fallback: "wing",
  hint: "Where the two cruise motors sit. At the front ends of the booms the propellers pull, and on a vertical takeoff aircraft they turn ahead of the lift rotors. At the rear ends they push behind the tail, which moves the balance point aft. The booms grow to reach them.",
  options: [
    { value: "wing", label: "Wing", note: "The propellers pull" },
    {
      value: "front",
      label: "Front ends of the booms",
      note: "The propellers pull",
    },
    {
      value: "rear",
      label: "Rear ends of the booms",
      note: "The propellers push",
    },
  ],
};
export const asksDrivePlace = (draft: Draft) =>
  onBooms(draft) &&
  !tiltsFront(draft) &&
  !isPetrol(draft) &&
  motorCount(draft) === 2;
export const drivePlaceOf = (draft: Draft): DrivePlace =>
  asksDrivePlace(draft)
    ? ((readChoice(draft, DRIVE_PLACE) as DrivePlace | null) ?? "wing")
    : "wing";

/** Whether a cruise motor on the centreline can go at either end. */
export const asksMount = (draft: Draft) =>
  !tiltsFront(draft) &&
  motorCount(draft) % 2 === 1 &&
  (isPetrol(draft) || tailOf(draft) !== "body");

/** Booms leave the back of the body free, so the motor starts there. */
export const mountField = (draft: Draft): ChoiceField => ({
  ...ENGINE_MOUNT,
  label: isPetrol(draft) ? ENGINE_MOUNT.label : "Motor position",
  fallback: onBooms(draft) ? "pusher" : "tractor",
});

/** Whether the propeller on the centreline turns behind the body. */
export const pushes = (draft: Draft) =>
  asksMount(draft) && readChoice(draft, mountField(draft)) === "pusher";

export function powerConflict(draft: Draft) {
  if (isPetrol(draft)) return null;
  if (
    !tiltsFront(draft) &&
    draft.choices.motorCount !== undefined &&
    (!countSchema.safeParse(draft.choices.motorCount).success ||
      draft.provisional.includes("motorCount"))
  )
    return "Choose a motor count on Equipment.";
  if (
    draft.choices.hardwareId &&
    (!selectedHardware(draft) || draft.provisional.includes("hardwareId"))
  )
    return "Choose a current power system on Equipment.";
  return null;
}

export function powerFields<T extends FieldSpec>(
  draft: Draft,
  fields: T[]
): T[] {
  const replaced = new Set([
    ...(selectedHardware(draft) ? [PROPULSION_SHARE.id] : []),
    ...(installedPack(draft) ? [PACK_POWER.id, SPECIFIC_ENERGY.id] : []),
  ]);
  return fields.filter((field) => !replaced.has(field.id));
}

/** The cruise drives in words, for a table of designs. */
export const drivesLabel = (draft: Draft) => {
  const drive = isPetrol(draft)
    ? selectedEngine(draft)
    : selectedHardware(draft);
  return `${motorCount(draft)} × ${drive?.name ?? "Estimated"}`;
};

/** The chosen battery, whether it comes with a power system or feeds lift only. */
export function installedPack(draft: Draft) {
  const battery =
    selectedHardware(draft)?.battery ?? selectedLiftBattery(draft);
  return (
    battery && {
      battery,
      whPerKg: battery.wh / battery.kg,
      wattsPerKg: (battery.volts * battery.maxA) / battery.kg,
    }
  );
}

/** The sizing entries in use, by group, for the cruise power of this study. */
export function activeSizingGroups(draft: Draft) {
  const groups = sizingGroupsFor(
    draft,
    selectedHardware(draft) !== null,
    selectedEngine(draft) !== null
  );
  if (isPetrol(draft))
    groups.push({
      title: "Lift and electronics battery",
      fields: petrolBatteryFields(draft),
    });
  return groups
    .map((group) => ({ ...group, fields: powerFields(draft, group.fields) }))
    .filter(({ fields }) => fields.length > 0);
}

export function installedPower(draft: Draft) {
  const kit = selectedHardware(draft);
  if (!kit) return null;
  const { motor, esc } = kit;
  return { kit, driveKg: motorCount(draft) * (motor.kg + esc.kg) };
}

// Keep the inner pair when adding a nose motor. A former nose motor must
// never appear at an outer wing station with the old centreline coordinates.
export function changeDriveCount(draft: Draft, count: string) {
  const before = motorCount(draft);
  const next = countSchema.parse(count);
  const choices = { ...draft.choices };
  for (const id of Object.keys(choices)) {
    const index = /^equipment\.(?:motor|esc)(\d+)\.[xyz]$/.exec(id)?.[1];
    if (index === undefined || draft.locked.includes(id)) continue;
    const centre = (n: number) => n === 1 || (n === 3 && index === "2");
    if (
      Number(index) >= Number(next) ||
      centre(before) !== centre(Number(next))
    )
      delete choices[id];
  }
  return {
    ...draft,
    choices: { ...choices, motorCount: next },
    provisional: draft.provisional.filter(
      (id) => id !== "motorCount" && id in choices
    ),
  };
}

/**
 * Moves the engine or motor to the other end. A position entered for the old
 * end is dropped, so it takes the suggested place at the new one.
 */
export function changeEngineMount(draft: Draft, mount: string): Draft {
  const part = isPetrol(draft) ? "engine" : `motor${motorCount(draft) - 1}`;
  const moved =
    mount === readChoice(draft, mountField(draft))
      ? draft
      : withoutPositions(draft, new RegExp(`^${part}\\.[xyz]$`));
  return writeChoices(moved, { [ENGINE_MOUNT.id]: mount });
}

/** Moves the pair of cruise motors, which take their suggested places there. */
export const changeDrivePlace = (draft: Draft, place: string): Draft =>
  writeChoices(
    place === readChoice(draft, DRIVE_PLACE)
      ? draft
      : withoutPositions(draft, /^(?:motor|esc)\d\.[xyz]$/),
    { [DRIVE_PLACE.id]: place }
  );

/** Drops the entered positions that `which` matches, unless they are locked. */
function withoutPositions(draft: Draft, which: RegExp): Draft {
  const { choices } = Object.keys(draft.choices)
    .filter(
      (id) =>
        id.startsWith("equipment.") &&
        which.test(id.slice("equipment.".length)) &&
        !draft.locked.includes(id)
    )
    .reduce(clearChoice, draft);
  return {
    ...draft,
    choices,
    provisional: draft.provisional.filter((id) => id in choices),
  };
}

/** Turns the lift motors over. Heights entered for the old side are dropped. */
export const changeLiftSide = (draft: Draft, side: string): Draft =>
  writeChoices(
    side === readChoice(draft, LIFT_SIDE)
      ? draft
      : withoutPositions(draft, /^lift\d\.z$/),
    { [LIFT_SIDE.id]: side }
  );

/**
 * Changes the tail. It decides where the booms and the cruise motor are, so
 * the motors take their suggested places again.
 */
export const changeTail = (draft: Draft, tail: string): Draft =>
  writeChoices(
    tail === readChoice(draft, TAIL)
      ? draft
      : withoutPositions(
          draft,
          /^(?:motor|esc|lift|tilt|tiltEsc|engine)\d*\.[xyz]$/
        ),
    { [TAIL.id]: tail }
  );
