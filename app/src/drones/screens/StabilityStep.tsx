import { useMemo } from "react";
import { Link } from "react-router-dom";

import {
  MotionPicker,
  StabilityCanvas,
  stabilityTitle,
  type Need,
} from "../../components/aerodynamics/StabilityView";
import { useFlightStability } from "../../components/aerodynamics/useFlightStability";
import { toText } from "../model/fields";
import { partFaces, SMOOTH } from "../model/mesh";
import { stabilityInputs, type StepNeed } from "../model/stability";
import { useStudy } from "../state/StudyProvider";
import { useBalanceAlerts, useBalanceMarks } from "../ui/BalanceAlerts";
import { StepFrame } from "../ui/StepFrame";
import { Unavailable } from "../ui/Unavailable";
import { useAerodynamicsSeed } from "./useAerodynamicsSeed";

const KMH = { label: "km/h", perMps: 3.6 };

const HINTS = {
  motions: {
    body: "Small changes from steady cruise at launch weight and constant thrust, with attached flow and without the body or propeller. The tail has a symmetric section at zero incidence.",
    cite: "Caughey, Introduction to Aircraft Stability and Control (2011), Tables 4.1 and 4.2; Raymer, 6th ed., Eqs. 16.41 and 16.56",
  },
  trim: {
    body: "From the stall speed at cruise altitude to the dive speed on Envelope. The elevator spans the whole tail.",
    cite: "Effectiveness: Sadraey, Aircraft Design (2012), Fig. 12.12, p. 659",
  },
  inertia: {
    body: "The placed parts about the balance point, each as a solid box where its size is known. The airframe's mass is spread over the wing, tails and body in general aviation proportions.",
    cite: "Raymer, Aircraft Design, 6th ed., Table 15.2, p. 568",
  },
};

export function StabilityStep() {
  const { study } = useStudy();
  const { draft } = study;
  const alerts = useBalanceAlerts();
  const { mark } = useBalanceMarks();
  const {
    seed,
    missing,
    geometry,
    massReady,
    parts,
    balance,
    section,
    noAirfoil,
  } = useAerodynamicsSeed();

  const { request, needs, elevatorNeeds } = useMemo(
    () =>
      seed
        ? stabilityInputs({
            draft,
            geometry,
            seed,
            massReady,
            parts,
            balance,
            section,
          })
        : { request: null, needs: [], elevatorNeeds: [] },
    [balance, draft, geometry, massReady, parts, section, seed]
  );
  const shell = useMemo(
    () =>
      geometry.thickness === null
        ? []
        : partFaces(geometry, geometry.thickness, SMOOTH).flatMap(
            ({ faces }) => faces
          ),
    [geometry]
  );
  const { result, error, motions, shown, picked, choose } = useFlightStability(
    `drone-${study.id}`,
    request
  );

  const linked = (items: StepNeed[]): Need[] =>
    items.map(({ path, label, need }) => ({
      to: `/drones/${study.id}/${path}`,
      label,
      need,
    }));

  const waiting = [
    ...missing.map(({ stepPath, stepLabel, items }) => ({
      path: stepPath,
      label: stepLabel,
      need: items.join(", "),
    })),
    ...needs,
  ];
  let body = <Unavailable>{error ?? "Calculating…"}</Unavailable>;
  if (waiting.length)
    body = (
      <Unavailable>
        <p className="m-0 mb-3">Waiting for:</p>
        <dl className="m-0 grid grid-cols-[minmax(100px,auto)_1fr] gap-x-6 gap-y-2.5 text-copy">
          {linked(waiting).map(({ to, label, need }) => (
            <div key={`${to}-${need}`} className="contents">
              <dt className="font-medium text-ink">
                <Link
                  to={to}
                  className="text-ink underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  {label}
                </Link>
              </dt>
              <dd className="m-0 text-ink-body">{need}</dd>
            </div>
          ))}
        </dl>
      </Unavailable>
    );
  else if (result && request && balance && shown)
    body = (
      <StabilityCanvas
        result={result}
        motion={shown}
        picked={picked}
        about={balance}
        limits={mark}
        shell={shell}
        inertia={request.inertia}
        cruiseMps={request.aerodynamics.airspeedMps}
        unit={KMH}
        piloted={false}
        hints={HINTS}
        sidewaysNeeds={linked([
          { path: "layout", label: "Layout", need: "a fin" },
        ])}
        elevatorNeeds={linked(elevatorNeeds)}
      />
    );

  const margin = result?.solution.staticMargin ?? null;
  return (
    <StepFrame
      step="stability"
      alerts={alerts}
      title={result ? stabilityTitle(result, false) : "Stability"}
      summary={
        result
          ? [
              ...(noAirfoil
                ? []
                : [
                    {
                      label: "Angle of attack",
                      value: `${toText(result.trim.alphaDeg, 1)}°`,
                    },
                  ]),
              {
                label: "Lift / drag",
                value: toText(result.trim.cl / result.trim.cd, 1),
              },
              {
                label: "Static margin",
                value: margin === null ? null : `${toText(margin * 100, 1)}%`,
                over: margin !== null && margin < 0,
              },
            ]
          : []
      }
      beforeRail={
        result && shown ? (
          <MotionPicker motions={motions} shown={shown.id} onChoose={choose} />
        ) : undefined
      }
    >
      {body}
    </StepFrame>
  );
}
