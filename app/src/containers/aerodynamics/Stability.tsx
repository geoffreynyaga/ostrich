import { useAtomValue } from "jotai";
import { useContext, useMemo, useState } from "react";

import {
  MotionPicker,
  StabilityCanvas,
  stabilityTitle,
  type Need,
} from "../../components/aerodynamics/StabilityView";
import { useFlightStability } from "../../components/aerodynamics/useFlightStability";
import { ViewChoice } from "../../components/scene/ViewControls";
import { Blocked } from "../../components/sheet/Blocked";
import { SheetFrame, SheetShell } from "../../components/sheet/SheetFrame";
import type { Waiting } from "../../components/sheet/waiting";
import { activeProjectIdAtom } from "../../domain/atoms";
import { KNOT_TO_MPS } from "../../domain/constants";
import { SHEETS } from "../../navigation/sheets";
import { useStabilityInputs, type BalanceLimit } from "./useStabilityInputs";

const KNOTS = { label: "kt", perMps: 1 / KNOT_TO_MPS };

const HINTS = {
  motions: {
    body: "Small changes from steady cruise at takeoff weight and constant thrust, with attached flow and without the body. The tail is assumed unswept, symmetric, at zero incidence and level with the wing and balance, and the fin's height is left out.",
    cite: "Caughey, Introduction to Aircraft Stability and Control (2011), Tables 4.1 and 4.2; Raymer, 6th ed., Eqs. 16.41 and 16.56",
  },
  trim: {
    body: "From the stall speed to the maximum speed, both turned into true airspeed at cruise altitude.",
    cite: "Effectiveness: Sadraey, Aircraft Design (2012), Fig. 12.12, p. 659",
  },
  inertia: {
    body: "From typical radii of gyration for this aircraft class, with the span, fuselage length and takeoff weight. The product of roll and yaw is taken as zero.",
    cite: "Raymer, Aircraft Design, 6th ed., Table 16.1 and Eqs. 16.52 to 16.54, p. 623",
  },
};

export default function Stability() {
  const { href } = useContext(SheetShell);
  const projectId = useAtomValue(activeProjectIdAtom) ?? "default";
  const [limit, setLimit] = useState<BalanceLimit>("aft");
  const { waiting, request, about, fin, sidewaysNeeds, elevatorNeeds } =
    useStabilityInputs(limit);
  const { result, error, motions, shown, picked, choose } = useFlightStability(
    `ga-${projectId}`,
    request
  );
  const shell = useMemo(
    () =>
      result
        ? [
            ...result.solution.panels.map(({ corners }) => [...corners]),
            ...(fin ? [fin] : []),
          ]
        : [],
    [fin, result]
  );

  const linked = (items: Waiting[]): Need[] =>
    items.map(({ path, need }) => ({
      to: href?.(path ?? "") ?? "",
      label: SHEETS.find((sheet) => sheet.path === path)?.label ?? "",
      need,
    }));

  let body = <p className="m-0 text-copy text-ink-muted">Calculating…</p>;
  if (waiting.length) body = <Blocked waiting={waiting} />;
  else if (error) body = <Blocked waiting={[]} problems={[error]} />;
  else if (result && request && about && shown)
    body = (
      <StabilityCanvas
        result={result}
        motion={shown}
        picked={picked}
        about={about}
        shell={shell}
        inertia={request.inertia}
        cruiseMps={request.aerodynamics.airspeedMps}
        unit={KNOTS}
        piloted
        hints={HINTS}
        sidewaysNeeds={linked(sidewaysNeeds)}
        elevatorNeeds={linked(elevatorNeeds)}
      />
    );

  const margin = result?.solution.staticMargin ?? null;
  return (
    <SheetFrame
      title={result ? stabilityTitle(result, true) : "Stability"}
      results={
        result
          ? [
              {
                label: "Angle of attack",
                value: `${result.trim.alphaDeg.toFixed(1)}°`,
              },
              {
                label: "Lift / drag",
                value: (result.trim.cl / result.trim.cd).toFixed(1),
              },
              {
                label: "Static margin",
                value: margin === null ? null : `${(margin * 100).toFixed(1)}%`,
                over: margin !== null && margin < 0,
              },
            ]
          : []
      }
      beforeEntries={
        request ? (
          <>
            <section className="flex items-center justify-between gap-3 px-5 py-[18px]">
              <h2 className="m-0 text-[16px] font-semibold text-ink">
                Balance
              </h2>
              <ViewChoice<BalanceLimit>
                label="Balance"
                value={limit}
                onChange={setLimit}
                options={[
                  { id: "forward", label: "Forward" },
                  { id: "aft", label: "Aft" },
                ]}
              />
            </section>
            {shown ? (
              <MotionPicker
                motions={motions}
                shown={shown.id}
                onChoose={choose}
              />
            ) : null}
          </>
        ) : undefined
      }
    >
      {body}
    </SheetFrame>
  );
}
