import { useAtomValue } from "jotai";
import { useMemo, type ReactNode } from "react";

import { Hint, type HintSpec } from "../../components/sheet/Hint";
import type { BalanceCheck } from "../model/balanceCheck";
import type { CgRange } from "../model/balanceLimits";
import { keyFor } from "../model/equipment";
import { isLocked, toText, writeChoices } from "../model/fields";
import { RECOMMENDED_HOVER_THRUST_RATIO } from "../model/liftSystem";
import { batteryMove, type BatteryMove } from "../model/packaging";
import {
  belowRecommended,
  cannotHold,
  leastMargin,
  motorFix,
  type MotorFix,
  type RotorMargin,
} from "../model/rotorMargins";
import { assemblyAtom, balanceAtom } from "../state/studySession";
import { useStudy } from "../state/StudyProvider";
import { Button, Notice, Todo } from "./controls";
import { balanceMark, type MotorMark } from "./sceneBalance";

const CG_HINT: HintSpec = {
  label: "Balance limits",
  body: "The launch and landing balance points are compared with the forward and aft limits under Balance on Equipment. Too far aft and the aircraft becomes hard to keep steady. Too far forward and the elevator cannot hold the nose up at the stall. The dashed red lines on the drawing are the limits.",
};

const MOTOR_HINT: HintSpec = {
  label: "Load on each lift motor",
  body: `The bench thrust of a motor over the weight it carries in a still hover. At least ${RECOMMENDED_HOVER_THRUST_RATIO} is recommended, which leaves room to steer and climb. At 1 or less it cannot hold its share. The load moves to the motors nearest the balance point, so a good total can hide a pair that falls short.`,
  formula:
    "equal shares where Σ(bench thrust × position) ÷ Σ bench thrust = balance point",
};

const away = (mm: number) =>
  `${toText(Math.abs(mm), 0)} mm ${mm < 0 ? "forward" : "aft"}`;

function rangeAdvice({ typed, calculated }: CgRange) {
  if (typed.forward || typed.aft)
    return "The forward limit is behind the aft limit. Check the limits entered.";
  return calculated.trim?.name === "elevon"
    ? "The forward limit is behind the aft limit. Larger elevons or a reflexed airfoil move it forward."
    : "The forward limit is behind the aft limit. A larger tail or elevator separates them.";
}

function batteryAdvice(
  { range, cgs }: BalanceCheck,
  move: BatteryMove | "blocked" | null
) {
  if (move && move !== "blocked")
    return move.onTarget
      ? `Moving the battery ${away(move.byMm)} puts it on target.`
      : `Moving the battery ${away(move.byMm)} brings it inside.`;
  const at = cgs[0]![0] * 1000;
  const goal =
    range.target?.mm ??
    (range.aftMm !== null && at > range.aftMm ? range.aftMm : range.forwardMm);
  const shift = goal === null ? "" : ` It has to move ${away(goal - at)}.`;
  return move === "blocked"
    ? `No battery position fixes this.${shift}`
    : shift.trim();
}

const pairName = (short: RotorMargin[]) => {
  if (short.every(({ front }) => front)) return "Front lift motors";
  return short.some(({ front }) => front) ? "Lift motors" : "Rear lift motors";
};

function motorAdvice(fix: MotorFix | null): string | null {
  if (!fix) return null;
  if (fix.cause === "thrust")
    return `All together they give ${toText(fix.ratio, 2)} times the weight, so no position reaches ${RECOMMENDED_HOVER_THRUST_RATIO}. Choose stronger motors.`;
  const { battery } = fix;
  const moved = battery && battery !== "blocked" ? battery : null;
  if (fix.cause === "cg")
    return moved
      ? `The CG is off target. Moving the battery ${away(moved.byMm)} fixes this.`
      : "The CG is off target. Bringing it back fixes this.";
  const follow = moved ? ` and the battery ${away(moved.byMm)}` : "";
  return `The cause is motor position, not the CG. With the front motors at ${toText(fix.frontMm, 0)} mm, ${away(fix.byMm)}${follow}, each has at least ${toText(fix.margin, 2)}.${
    fix.margin < RECOMMENDED_HOVER_THRUST_RATIO
      ? ` Reaching ${RECOMMENDED_HOVER_THRUST_RATIO} needs stronger motors.`
      : ""
  }`;
}

function motorHint(fix: MotorFix | null): HintSpec {
  if (fix?.cause !== "placement") return MOTOR_HINT;
  const battery =
    fix.battery && fix.battery !== "blocked" && fix.battery.onTarget
      ? "The battery then brings it back to the target."
      : "The battery cannot bring it all the way back to the target.";
  return {
    ...MOTOR_HINT,
    body: `${MOTOR_HINT.body} Moving the front motors shifts the balance point ${away(fix.cgShiftMm)}. ${battery}`,
  };
}

/** The balance check with what the drawings show of it. */
export function useBalanceMarks() {
  const check = useAtomValue(balanceAtom);
  return useMemo(() => {
    const short = check?.rotors?.filter(belowRecommended) ?? [];
    return {
      check,
      mark: check && balanceMark(check.range, check.reading.label),
      shortfalls: short.map((rotor): MotorMark => ({
        at: rotor.point,
        text: `${toText(rotor.margin, 2)}× its load`,
        failed: cannotHold(rotor),
      })),
    };
  }, [check]);
}

/**
 * What the balance needs a person to see, for the top of a step's panel. Null
 * when there is nothing, since an empty panel would still take its room.
 */
export function useBalanceAlerts({
  motors = false,
}: { motors?: boolean } = {}): ReactNode[] | null {
  const { study, starts, update } = useStudy();
  const { draft } = study;
  const result = useAtomValue(assemblyAtom);
  const check = useAtomValue(balanceAtom);
  const short = check?.rotors?.filter(belowRecommended) ?? [];
  const showMotors = motors && short.length > 0;
  const fix = useMemo(
    () =>
      showMotors && check
        ? motorFix(
            draft,
            check.geometry,
            check.loads,
            result.status === "ok" ? result : null,
            check.range,
            starts.preview
          )
        : null,
    [check, draft, result, showMotors, starts]
  );
  if (!check) return null;

  const { label } = check.reading;
  const battery = keyFor("battery", "x");
  const write = (changes: Record<string, string>) =>
    update((current) => ({
      ...current,
      draft: writeChoices(current.draft, changes),
    }));
  const free = (changes: Record<string, string>) =>
    Object.keys(changes).every((key) => !isLocked(draft, key));
  const alerts: ReactNode[] = [];

  if (label) {
    const move = check.range.crossed
      ? null
      : batteryMove(draft, check.geometry, check.loads, check.range);
    alerts.push(
      <Notice
        key="cg"
        actions={
          move && move !== "blocked" && !isLocked(draft, battery) ? (
            <Button
              primary
              onClick={() => write({ [battery]: toText(move.toMm, 1) })}
            >
              Move the battery
            </Button>
          ) : null
        }
      >
        <span className="flex items-center gap-2 font-semibold">
          {label}
          <Hint inputId="cg-alert" spec={CG_HINT} />
        </span>
        <span className="mt-1 block">
          {check.range.crossed
            ? rangeAdvice(check.range)
            : batteryAdvice(check, move)}
        </span>
      </Notice>
    );
  }

  if (showMotors) {
    const failed = short.some(cannotHold);
    let changes: Record<string, string> | null = null;
    let action = "Move the battery";
    if (fix?.cause === "placement") {
      ({ changes } = fix);
      action =
        battery in changes ? "Move the motors and battery" : "Move the motors";
    } else if (
      fix?.cause === "cg" &&
      !label &&
      fix.battery &&
      fix.battery !== "blocked"
    )
      changes = { [battery]: toText(fix.battery.toMm, 1) };
    const apply = changes && free(changes) ? changes : null;
    const text = (
      <>
        <span className="flex items-center gap-2 font-semibold">
          {failed
            ? `${pairName(short.filter(cannotHold))} cannot hold their share`
            : `${pairName(short)} at ${toText(leastMargin(short), 2)} times their load`}
          <Hint inputId="motor-alert" spec={motorHint(fix)} />
        </span>
        <span className="mt-1 block">
          {failed
            ? `${toText(leastMargin(short), 2)} times their load. `
            : `At least ${RECOMMENDED_HOVER_THRUST_RATIO} is recommended. `}
          {motorAdvice(fix)}
          {fix?.cause === "placement" && fix.clash
            ? ` That position needs a change first: ${fix.clash}`
            : null}
        </span>
      </>
    );
    alerts.push(
      failed ? (
        <Notice
          key="motors"
          actions={
            apply ? (
              <Button primary onClick={() => write(apply)}>
                {action}
              </Button>
            ) : null
          }
        >
          {text}
        </Notice>
      ) : (
        <Todo
          key="motors"
          {...(apply && { action, onAction: () => write(apply) })}
        >
          {text}
        </Todo>
      )
    );
  }
  return alerts.length ? alerts : null;
}
