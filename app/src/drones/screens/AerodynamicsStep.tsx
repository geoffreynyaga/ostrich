import { useState } from "react";
import { Link } from "react-router-dom";

import {
  AerodynamicsControlRail,
  AerodynamicsLabCanvas,
} from "../../components/aerodynamics/AerodynamicsLabView";
import { useAerodynamicsLab } from "../../components/aerodynamics/useAerodynamicsLab";
import type { LatticeDisplayOptions } from "../../components/aerodynamics/VortexLatticeScene";
import { toText } from "../model/fields";
import { useStudy } from "../state/StudyProvider";
import { useBalanceAlerts, useBalanceMarks } from "../ui/BalanceAlerts";
import { PanelSection, StepFrame } from "../ui/StepFrame";
import { Unavailable } from "../ui/Unavailable";
import { useAerodynamicsSeed } from "./useAerodynamicsSeed";

export function AerodynamicsStep() {
  const { study } = useStudy();
  const [display, setDisplay] = useState<LatticeDisplayOptions>({
    camera: "3D",
    showGrid: true,
    showVortices: true,
    showWake: true,
    showComparison: true,
  });

  const alerts = useBalanceAlerts();
  const { mark } = useBalanceMarks();
  const { seed, missing, noAirfoil, cgMissing } = useAerodynamicsSeed();
  const lab = useAerodynamicsLab(`drone-${study.id}`, seed);
  const baseline = lab.result?.baseline ?? null;

  const title = baseline
    ? `Span efficiency ${toText(baseline.spanEfficiency, 3)} at ${toText(lab.controls.alphaDeg, 1)}° angle of attack`
    : "Aerodynamics";
  let bodyContent = (
    <Unavailable>
      <p className="m-0 mb-3">Waiting for:</p>
      <dl className="m-0 grid grid-cols-[minmax(100px,auto)_1fr] gap-x-6 gap-y-2.5 text-copy">
        {missing.map((gap) => (
          <div key={gap.stepPath} className="contents">
            <dt className="font-medium text-ink">
              <Link
                to={`/drones/${study.id}/${gap.stepPath}`}
                className="text-ink underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                {gap.stepLabel}
              </Link>
            </dt>
            <dd className="m-0 text-ink-body">{gap.items.join(", ")}</dd>
          </div>
        ))}
      </dl>
    </Unavailable>
  );
  if (seed && lab.result) {
    bodyContent = (
      <AerodynamicsLabCanvas
        result={lab.result}
        cgX={seed.cgX}
        balance={mark}
        display={display}
        onDisplayChange={setDisplay}
        assumptions="Attached flow at small angles, without friction, stall or the body. The tail has a symmetric section at zero incidence."
      />
    );
  } else if (seed && lab.error) {
    bodyContent = <Unavailable>{lab.error}</Unavailable>;
  } else if (seed) {
    bodyContent = <Unavailable>Calculating…</Unavailable>;
  }

  return (
    <StepFrame
      step="aerodynamics"
      title={title}
      alerts={alerts}
      summary={
        baseline
          ? [
              { label: "Lift coefficient", value: toText(baseline.cl, 3) },
              {
                label: "Induced drag coefficient",
                value: toText(baseline.cdi, 5),
              },
              {
                label: "Lift / induced drag",
                value: toText(baseline.liftToInducedDrag, 1),
              },
              {
                label: "Neutral point",
                value: `${toText(baseline.neutralX * 1000, 0)} mm`,
              },
              {
                label: "Static margin",
                value:
                  baseline.staticMargin !== null
                    ? `${toText(baseline.staticMargin * 100, 1)}%`
                    : null,
                over:
                  baseline.staticMargin !== null && baseline.staticMargin < 0,
              },
              {
                label: "Root bending",
                value: `${toText(baseline.rootBendingNm, 1)} N·m`,
              },
            ]
          : []
      }
      rail={
        seed ? (
          <AerodynamicsControlRail
            controls={lab.controls}
            onPatch={lab.patchControls}
            onReset={lab.resetControls}
            hasOverrides={lab.hasOverrides}
            cruise={seed}
          />
        ) : undefined
      }
      after={
        seed && (cgMissing || noAirfoil) ? (
          <PanelSection>
            {noAirfoil ? (
              <p className="m-0 text-small text-ink-muted">
                Symmetric section. Choose an airfoil in{" "}
                <Link
                  to={`/drones/${study.id}/design`}
                  className="text-ink underline underline-offset-4"
                >
                  Design
                </Link>
              </p>
            ) : null}
            {cgMissing ? (
              <p className="m-0 text-small text-ink-muted">
                Balance not set. Place the parts in{" "}
                <Link
                  to={`/drones/${study.id}/equipment`}
                  className="text-ink underline underline-offset-4"
                >
                  Equipment
                </Link>
              </p>
            ) : null}
          </PanelSection>
        ) : undefined
      }
    >
      {bodyContent}
    </StepFrame>
  );
}
